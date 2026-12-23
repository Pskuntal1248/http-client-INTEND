package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Serial bounded graph execution. Private child engine isolates captures from ordinary workspace sessions. */
final class WorkflowRun {

  final Engine owner;
  final AtomicBoolean busy = new AtomicBoolean();
  volatile boolean cancelled;
  volatile Engine child;
  volatile String currentRun = "";
  ObjectNode prepared,
    state = Json.obj().put("state", "idle");
  String ticket, signature;
  long expires;
  Map<String, String> credentials;
  JsonNode plan, workspace;
  Map<String, JsonNode> environments = new HashMap<>();

  WorkflowRun(Engine e) {
    owner = e;
  }

  String fingerprint(JsonNode w, JsonNode p) throws Exception {
    ObjectNode values = Json.obj();
    new TreeMap<>(owner.secrets).forEach(values::put);
    ArrayNode folders = Json.arr();
    for (JsonNode node : p.path("nodes")) {
      if (p.path("version").asInt() == 2 && !WorkflowV2.sends(node)) continue;
      JsonNode r = request(w, Json.text(node, "requestId"));
      String envId = r.has("environmentId")
        ? Json.text(r, "environmentId")
        : Json.text(w, "selectedEnvironment");
      for (JsonNode env : w.path("environments"))
        if (Json.text(env, "id").equals(envId)) folders.add(
          FolderVariables.environment(owner.store, r, env)
        );
    }
    return HexFormat.of().formatHex(
      MessageDigest.getInstance("SHA-256").digest(
        (w.toString() + p.toString() + values + folders).getBytes(StandardCharsets.UTF_8)
      )
    );
  }

  synchronized ObjectNode prepare(JsonNode scenario, JsonNode w) throws Exception {
    Json.require(!busy.get(), "Graph execution already active");
    ticket = null;
    ObjectNode valid = WorkflowScenario.bind(scenario, w);
    for (JsonNode node : valid.path("nodes")) {
      if (valid.path("version").asInt() == 2 && !WorkflowV2.sends(node)) continue;
      JsonNode r = request(w, Json.text(node, "requestId"));
      Json.require(
        !Json.text(r, "url").contains("{{"),
        "Graph destinations must be literal HTTP(S) URLs;captured/environment/generated destinations refused"
      );
      String reviewedUrl = Json.text(r, "url");
      if (valid.path("version").asInt() == 2) for (JsonNode b : node.path("bindings"))
        if (Json.text(b, "target").equals("path")) reviewedUrl = reviewedUrl.replace(
          "{" + Json.text(b, "key") + "}",
          "reviewed-segment"
        );
      Json.url(reviewedUrl, false);
      Json.require(
        !r.path("upload").isObject(),
        "Graph file uploads unsupported;exact file payload review required separately"
      );
      Json.require(
        !Set.of("plugin", "digest").contains(Json.text(r.path("auth"), "kind")),
        "Graph auth extensions/Digest challenge replay unsupported"
      );
      Json.require(
        !r.path("useSessionCookies").asBoolean() && !r.path("useClientCertificate").asBoolean(),
        "Graph child engine does not inherit cookies/client certificates;disable those options explicitly"
      );
    }
    plan = valid;
    workspace = w.deepCopy();
    credentials = new HashMap<>(owner.secrets);
    credentials.keySet().removeIf(k -> k.startsWith("capture:"));
    ticket = UUID.randomUUID().toString();
    expires = System.currentTimeMillis() + 120000;
    signature = fingerprint(w, valid);
    prepared = Json.obj()
      .put("ticket", ticket)
      .put("expiresAt", expires)
      .put("maximumSends", valid.path("maxSteps").asInt())
      .put(
        "notice",
        "Serial graph execution behind the visual editor. Exact plan and complete local request bodies/ordinary environment data below;actual session secrets hidden. These local values may be private. Any reached node may send to its configured destination using those credentials. Conditional branches/repeats/cycles/retries use hard total attempt cap and5minute deadline. Explicit retry only HTTP GET/HEAD,never mutations. Captures private to this run,not global. No automatic save/remote/model calls."
      );
    prepared.set("scenario", valid.deepCopy());
    prepared.set("workspace", Json.clean(w));
    ArrayNode destinations = Json.arr();
    for (JsonNode node : valid.path("nodes")) {
      if (valid.path("version").asInt() == 2 && !WorkflowV2.sends(node)) continue;
      JsonNode r = request(w, Json.text(node, "requestId"));
      String envId = r.has("environmentId")
        ? Json.text(r, "environmentId")
        : Json.text(w, "selectedEnvironment");
      for (JsonNode env : w.path("environments"))
        if (Json.text(env, "id").equals(envId)) {
          JsonNode effective = FolderVariables.environment(owner.store, r, env);
          ObjectNode detail = Json.obj()
            .put("node", Json.text(node, "id"))
            .put("destination", Json.text(r, "url"))
            .put("method", Json.text(r, "method"));
          detail.set(
            "environment",
            Json.clean(Json.obj().set("environments", Json.arr().add(effective)))
              .path("environments")
              .get(0)
          );
          destinations.add(detail);
        }
    }
    environments.clear();
    for (JsonNode node : valid.path("nodes")) {
      if (valid.path("version").asInt() == 2 && !WorkflowV2.sends(node)) continue;
      JsonNode r = request(w, Json.text(node, "requestId"));
      String id = r.has("environmentId")
        ? Json.text(r, "environmentId")
        : Json.text(w, "selectedEnvironment");
      for (JsonNode env : w.path("environments"))
        if (Json.text(env, "id").equals(id)) environments.put(
          Json.text(node, "id"),
          FolderVariables.environment(owner.store, r, env)
        );
    }
    prepared.set("nodeDestinations", destinations);
    return prepared.deepCopy();
  }

  static JsonNode request(JsonNode w, String id) {
    for (JsonNode r : w.path("requests")) if (Json.text(r, "id").equals(id)) return r;
    throw new IllegalArgumentException("Request missing");
  }

  synchronized ObjectNode start(String token, JsonNode scenario, JsonNode w) throws Exception {
    Json.require(ticket != null && ticket.equals(token), "Review this graph first");
    ticket = null;
    Json.require(
      System.currentTimeMillis() < expires &&
        signature.equals(fingerprint(w, WorkflowScenario.bind(scenario, w))),
      "Graph/workspace/session secrets changed or review expired"
    );
    Json.require(busy.compareAndSet(false, true), "Graph already active");
    cancelled = false;
    state = Json.obj()
      .put("state", "running")
      .put("attempts", 0)
      .put("nextNode", Json.text(plan, "entry"))
      .put("error", "");
    state.set("rows", Json.arr());
    JsonNode runPlan = plan.deepCopy(),
      runWorkspace = workspace.deepCopy();
    Map<String, JsonNode> runEnvironments = new HashMap<>(environments);
    Map<String, String> secrets = new HashMap<>(credentials);
    credentials = null;
    owner.workers.submit(() -> execute(runPlan, runWorkspace, secrets, runEnvironments));
    return snapshot();
  }

  void check(long deadline) {
    Json.require(
      !cancelled && !owner.closed && System.nanoTime() < deadline,
      "Graph cancelled or5minute deadline reached"
    );
  }

  void execute(JsonNode p, JsonNode w, Map<String, String> ss, Map<String, JsonNode> envs) {
    if (p.path("version").asInt() == 2) {
      executeTyped(p, w, ss, envs);
      return;
    }
    long deadline = System.nanoTime() + TimeUnit.MINUTES.toNanos(5);
    Engine engine = new Engine(owner.store);
    child = engine;
    engine.secrets.putAll(ss);
    String next = Json.text(p, "entry");
    JsonNode previous = null;
    int attempts = 0,
      visits = 0;
    try {
      while (!next.isEmpty()) {
        check(deadline);
        Json.require(++visits <= 500, "Graph exceeds500 node visits");
        JsonNode node = WorkflowScenario.find(p, next);
        synchronized (this) {
          state.put("nextNode", next);
        }
        String kind = Json.text(node.path("condition"), "kind");
        boolean condition =
          kind.equals("always") ||
          (previous != null &&
            ((kind.equals("previous-passed") && passed(previous)) ||
              (kind.equals("previous-failed") && !passed(previous)) ||
              (kind.equals("previous-status") &&
                previous.path("status").asInt() == node.path("condition").path("status").asInt())));
        if (!condition) {
          row(next, 0, 0, null, "condition-false");
          next = Json.text(node, "onFailure");
          continue;
        }
        boolean ok = true;
        JsonNode request = request(w, Json.text(node, "requestId"));
        JsonNode environment = envs.get(next);
        Json.require(environment != null, "Environment missing");
        for (int repeat = 1; repeat <= node.path("repeat").asInt(); repeat++) {
          for (int retry = 0; retry <= node.path("retries").asInt(); retry++) {
            check(deadline);
            Json.require(
              attempts < p.path("maxSteps").asInt(),
              "Graph attempt cap reached;no further request sent"
            );
            attempts++;
            synchronized (this) {
              state.put("attempts", attempts);
            }
            synchronized (this) {
              check(deadline);
              currentRun = engine.startWorkflow(request, environment);
            }
            Engine.Run run = engine.run(currentRun);
            while (run.active()) {
              check(deadline);
              Thread.sleep(20);
            }
            previous = run.snapshot();
            currentRun = "";
            ok = passed(previous);
            row(next, repeat, retry, previous, ok ? "passed" : "failed");
            if (ok) break;
            if (retry < node.path("retries").asInt()) delay(node.path("delayMs").asInt(), deadline);
          }
          if (!ok) break;
          if (repeat < node.path("repeat").asInt()) delay(node.path("delayMs").asInt(), deadline);
        }
        next = Json.text(node, ok ? "onSuccess" : "onFailure");
      }
      check(deadline);
      synchronized (this) {
        boolean failed =
          state.path("rows").size() > 0 &&
          !Json.text(state.path("rows").get(state.path("rows").size() - 1), "outcome").equals(
            "passed"
          );
        state.put("state", failed ? "failed" : "complete").put("nextNode", "");
        if (failed) state.put(
          "error",
          "Run ended on request/assertion failure or condition-false. Inspect metadata rows. No earlier mutation replayed."
        );
      }
    } catch (Exception error) {
      synchronized (this) {
        state
          .put("state", cancelled ? "cancelled" : "error")
          .put(
            "error",
            cancelled
              ? "Graph cancelled;already sent requests are not undone"
              : "Graph stopped:attempt/visit/deadline/request failure. Inspect rows;no automatic retry beyond reviewed safe-node limit."
          );
      }
    } finally {
      engine.close();
      child = null;
      currentRun = "";
      busy.set(false);
    }
  }

  void executeTyped(JsonNode p, JsonNode w, Map<String, String> ss, Map<String, JsonNode> envs) {
    Engine engine = new Engine(owner.store);
    child = engine;
    engine.secrets.putAll(ss);
    Map<String, JsonNode> responses = new HashMap<>();
    long deadline = System.nanoTime() + TimeUnit.MINUTES.toNanos(5);
    String next = Json.text(p, "entry");
    int attempts = 0,
      visits = 0;
    boolean terminal = true;
    try {
      while (!next.isEmpty()) {
        check(deadline);
        Json.require(++visits <= 500, "Typed graph exceeds500visits");
        JsonNode n = WorkflowScenario.find(p, next);
        String type = WorkflowV2.type(n);
        synchronized (this) {
          state.put("nextNode", next);
        }
        boolean ok;
        if (type.equals("stop")) {
          terminal = Json.text(n, "stopState").equals("passed");
          row(next, 0, 0, null, terminal ? "passed" : "failed");
          break;
        }
        if (Set.of("assert", "if").contains(type)) {
          ok = WorkflowV2.predicate(n.path("predicate"), responses);
          row(next, 0, 0, null, ok ? "passed" : type.equals("if") ? "branch-false" : "failed");
          JsonNode observed = WorkflowV2.value(
            responses,
            Json.text(n.path("predicate"), "source"),
            Json.text(n.path("predicate"), "pointer")
          );
          synchronized (this) {
            ObjectNode metadata = (ObjectNode) state
              .path("rows")
              .get(state.path("rows").size() - 1);
            metadata.put("comparison", Json.text(n.path("predicate"), "operator"));
            metadata.set("expected", n.path("predicate").path("expected"));
            if (observed.isNumber() || observed.isBoolean()) metadata.set("actual", observed);
            else metadata.put("actual", "[private scalar omitted]");
          }
        } else {
          JsonNode original = request(w, Json.text(n, "requestId"));
          int count = type.equals("poll")
            ? n.path("maxAttempts").asInt()
            : n.path("repeat").asInt();
          long nodeDeadline = type.equals("poll")
            ? Math.min(
                deadline,
                System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(n.path("timeoutMs").asLong())
              )
            : deadline;
          ok = false;
          for (int i = 1; i <= count; i++) {
            for (int retry = 0; retry <= n.path("retries").asInt(); retry++) {
              check(nodeDeadline);
              Json.require(attempts < p.path("maxSteps").asInt(), "Typed graph send cap reached");
              ObjectNode bound = WorkflowV2.boundRequest(original, n, responses);
              for (JsonNode binding : n.path("bindings")) {
                String target = Json.text(binding, "target"),
                  key = Json.text(binding, "key");
                if (Set.of("header", "query").contains(target)) {
                  String field = target.equals("header") ? "headers" : "params";
                  for (JsonNode pair : bound.path(field))
                    if (Json.text(pair, "key").equals(key)) engine.secrets.put(
                      "request:" +
                        Json.text(bound, "id") +
                        ":" +
                        (target.equals("header") ? "header" : "param") +
                        ":" +
                        key,
                      Json.text(pair, "value")
                    );
                }
              }
              synchronized (this) {
                state.put("attempts", ++attempts);
                currentRun = engine.startWorkflow(bound, envs.get(next));
              }
              Engine.Run run = engine.run(currentRun);
              while (run.active()) {
                check(nodeDeadline);
                Thread.sleep(20);
              }
              JsonNode response = run.snapshot();
              engine.runs.remove(currentRun);
              currentRun = "";
              responses.put(next, response);
              long bytes = 0;
              for (JsonNode saved : responses.values())
                bytes += Json.text(saved, "body").length() * 2L;
              Json.require(bytes <= 8 * 1024 * 1024, "Private response memory exceeds8MiB");
              ok = passed(response);
              if (type.equals("poll") && ok) ok = WorkflowV2.predicate(
                n.path("predicate"),
                responses
              );
              row(
                next,
                i,
                retry,
                response,
                ok ? "passed" : type.equals("poll") ? "poll-pending" : "failed"
              );
              if (ok || type.equals("poll")) break;
              if (retry < n.path("retries").asInt()) delay(n.path("delayMs").asInt(), nodeDeadline);
            }
            if (type.equals("poll")) {
              if (ok) break;
              if (i < count) delay(n.path("waitMs").asInt(), nodeDeadline);
            } else {
              if (!ok) break;
              if (i < count) delay(n.path("delayMs").asInt(), nodeDeadline);
            }
          }
        }
        terminal = ok;
        next = Json.text(n, ok ? "onSuccess" : "onFailure");
      }
      check(deadline);
      synchronized (this) {
        state.put("state", terminal ? "complete" : "failed").put("nextNode", "");
        if (!terminal) state.put(
          "error",
          "Typed graph ended on failed assertion/request,poll limit or false branch. No earlier POST replayed."
        );
      }
    } catch (Exception e) {
      synchronized (this) {
        state
          .put("state", cancelled ? "cancelled" : "error")
          .put(
            "error",
            "Typed graph stopped:missing/invalid data,bound,cancellation or deadline. No automatic mutation replay. Inspect metadata rows."
          );
      }
    } finally {
      responses.clear();
      engine.close();
      child = null;
      currentRun = "";
      busy.set(false);
    }
  }

  static boolean passed(JsonNode result) {
    if (
      !Json.text(result, "state").equals("complete") ||
      result.path("status").asInt() < 200 ||
      result.path("status").asInt() >= 400
    ) return false;
    for (JsonNode test : result.path("tests")) if (!test.path("passed").asBoolean()) return false;
    return true;
  }

  void delay(int ms, long deadline) throws Exception {
    for (int left = ms; left > 0; left -= Math.min(left, 50)) {
      check(deadline);
      Thread.sleep(Math.min(left, 50));
    }
  }

  synchronized void row(String node, int repeat, int retry, JsonNode run, String outcome) {
    ObjectNode row = Json.obj()
      .put("node", node)
      .put("repeat", repeat)
      .put("retry", retry)
      .put("outcome", outcome);
    if (run != null) row
      .put("status", run.path("status").asInt())
      .put("elapsedMs", run.path("elapsedMs").asLong())
      .put("requestId", Json.text(run, "requestId"));
    ((ArrayNode) state.path("rows")).add(row);
    Json.require(state.path("rows").size() <= 1000, "Graph report row bound");
  }

  synchronized ObjectNode snapshot() {
    return state.deepCopy();
  }

  synchronized void cancel() {
    cancelled = true;
    ticket = null;
    credentials = null;
    Engine e = child;
    if (e != null && !currentRun.isEmpty()) try {
      e.run(currentRun).cancel("Graph cancelled");
    } catch (Exception ignored) {}
  }
}
