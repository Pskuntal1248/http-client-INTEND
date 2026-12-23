package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class WorkflowV2Test {

  @TempDir
  Path temp;

  Engine engine;
  HttpServer server;
  String base;
  AtomicInteger posts = new AtomicInteger(),
    reads = new AtomicInteger();

  @BeforeEach
  void setup() throws Exception {
    engine = new Engine(new Store(temp));
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext("/login", x -> {
      posts.incrementAndGet();
      reply(x, "{\"token\":\"private-token\"}");
    });
    server.createContext("/orders", x -> {
      if (x.getRequestMethod().equals("POST")) {
        posts.incrementAndGet();
        assertEquals("Bearer private-token", x.getRequestHeaders().getFirst("Authorization"));
        reply(x, "{\"id\":\"ord42\"}");
      } else {
        assertEquals("/orders/ord42", x.getRequestURI().getPath());
        int count = reads.incrementAndGet();
        reply(x, "{\"status\":\"" + (count >= 2 ? "ready" : "pending") + "\",\"total\":54}");
      }
    });
    server.start();
    base = "http://127.0.0.1:" + server.getAddress().getPort();
  }

  void reply(HttpExchange x, String text) {
    try {
      byte[] b = text.getBytes();
      x.sendResponseHeaders(200, b.length);
      x.getResponseBody().write(b);
      x.close();
    } catch (Exception e) {
      throw new RuntimeException(e);
    }
  }

  @AfterEach
  void close() {
    engine.close();
    server.stop(0);
  }

  ObjectNode node(String id, String type, String success, String failure) {
    ObjectNode n = Json.obj()
      .put("id", id)
      .put("type", type)
      .put("onSuccess", success)
      .put("onFailure", failure);
    if (type.equals("request") || type.equals("poll")) {
      n.put("requestId", id).put("repeat", 1).put("retries", 0).put("delayMs", 0);
      n.set("bindings", Json.arr());
    }
    return n;
  }

  ObjectNode predicate(String source, String pointer, JsonNode expected) {
    ObjectNode p = Json.obj()
      .put("source", source)
      .put("pointer", pointer)
      .put("operator", "equals");
    p.set("expected", expected);
    return p;
  }

  ObjectNode binding(String source, String pointer, String target, String key, String prefix) {
    return Json.obj()
      .put("source", source)
      .put("pointer", pointer)
      .put("target", target)
      .put("key", key)
      .put("prefix", prefix);
  }

  ObjectNode plan() {
    ObjectNode p = Json.obj()
      .put("version", 2)
      .put("name", "Order lifecycle")
      .put("entry", "login")
      .put("maxSteps", 5);
    ObjectNode login = node("login", "request", "create", "stop"),
      create = node("create", "request", "poll", "stop"),
      poll = node("poll", "poll", "assert", "stop"),
      assertion = node("assert", "assert", "done", "stop"),
      stop = node("stop", "stop", "", ""),
      done = node("done", "stop", "", "");
    ((ArrayNode) create.path("bindings")).add(
      binding("login", "/token", "header", "Authorization", "Bearer ")
    );
    ((ArrayNode) poll.path("bindings")).add(binding("create", "/id", "path", "orderId", ""));
    poll.put("maxAttempts", 3).put("waitMs", 0).put("timeoutMs", 5000);
    poll.set("predicate", predicate("poll", "/status", Json.M.getNodeFactory().textNode("ready")));
    assertion.set("predicate", predicate("poll", "/total", Json.M.getNodeFactory().numberNode(49)));
    stop.put("stopState", "failed");
    done.put("stopState", "passed");
    p.set("nodes", Json.arr().add(login).add(create).add(poll).add(assertion).add(stop).add(done));
    return p;
  }

  ObjectNode workspace() {
    ObjectNode w = Json.empty();
    ArrayNode requests = (ArrayNode) w.path("requests");
    for (String id : new String[] { "login", "create", "poll" }) {
      ObjectNode r = GitWorkspaceTest.workspace().path("requests").get(0).deepCopy();
      r.put("id", id)
        .put("name", id)
        .put("method", id.equals("poll") ? "GET" : "POST")
        .put(
          "url",
          base +
            (id.equals("login") ? "/login" : id.equals("create") ? "/orders" : "/orders/{orderId}")
        )
        .put("body", "{}");
      r.set("auth", Json.obj().put("kind", "none").put("username", "").put("secret", ""));
      r.set("assertions", Json.arr());
      requests.add(r);
    }
    return w;
  }

  JsonNode run(ObjectNode p, ObjectNode w) throws Exception {
    var review = engine.workflow.prepare(p, w);
    assertEquals(0, posts.get());
    engine.workflow.start(Json.text(review, "ticket"), p, w);
    for (int i = 0; i < 1000 && engine.workflow.busy.get(); i++) Thread.sleep(10);
    assertFalse(engine.workflow.busy.get());
    return engine.workflow.snapshot();
  }

  @Test
  void actualLoginCreatePollAssertFailureStopsWithoutPostReplay() throws Exception {
    JsonNode result = run(plan(), workspace());
    assertEquals("failed", Json.text(result, "state"));
    assertEquals(2, posts.get());
    assertEquals(2, reads.get());
    assertEquals(4, result.path("attempts").asInt());
    assertEquals(6, result.path("rows").size());
    assertFalse(result.toString().contains("private-token"));
    assertFalse(result.toString().contains("ord42"));
    assertEquals("failed", Json.text(result.path("rows").get(4), "outcome"));
    assertFalse(Files.exists(temp.resolve("workflow-responses.json")));
  }

  @Test
  void readySuccessAndFalseBranchNoSend() throws Exception {
    ObjectNode p = plan();
    ((ObjectNode) p.path("nodes").get(3).path("predicate")).set(
      "expected",
      Json.M.getNodeFactory().numberNode(54)
    );
    ((ObjectNode) p.path("nodes").get(3)).put("type", "if");
    assertEquals("complete", Json.text(run(p, workspace()), "state"));
    assertEquals(2, posts.get());
    assertEquals(2, reads.get());
  }

  @Test
  void boundsMissingSourceAndUnsafeBindingRefused() throws Exception {
    ObjectNode p = plan();
    ((ObjectNode) p.path("nodes").get(2)).put("maxAttempts", 0);
    ObjectNode invalid = p;
    assertThrows(Exception.class, () -> WorkflowScenario.validate(invalid));
    p = plan();
    ((ObjectNode) p.path("nodes").get(2)).put("requestId", "create");
    ObjectNode bad = p;
    assertThrows(Exception.class, () -> WorkflowScenario.bind(bad, workspace()));
    var r = workspace().path("requests").get(0);
    ObjectNode n = node("x", "request", "", "");
    ((ArrayNode) n.path("bindings")).add(
      binding("missing", "/token", "header", "Authorization", "")
    );
    assertThrows(Exception.class, () -> WorkflowV2.boundRequest(r, n, new java.util.HashMap<>()));
  }

  @Test
  void cappedPollFollowsFailedStopAndMutationsNeverReplay() throws Exception {
    ObjectNode p = plan();
    ((ObjectNode) p.path("nodes").get(2)).put("maxAttempts", 1);
    JsonNode result = run(p, workspace());
    assertEquals("failed", Json.text(result, "state"));
    assertEquals(2, posts.get());
    assertEquals(1, reads.get());
    assertEquals(3, result.path("attempts").asInt());
    assertEquals("stop", Json.text(result.path("rows").get(3), "node"));
  }

  @Test
  void scalarBodyQueryBindingsAndHostEscapeRefusal() throws Exception {
    ObjectNode original = (ObjectNode) workspace().path("requests").get(1);
    ObjectNode n = node("create", "request", "", "");
    ((ArrayNode) n.path("bindings")).add(binding("login", "/number", "body", "quantity", ""));
    ((ArrayNode) n.path("bindings")).add(binding("login", "/number", "query", "count", ""));
    var responses = new java.util.HashMap<String, JsonNode>();
    responses.put("login", Json.obj().put("body", "{\"number\":4}"));
    ObjectNode bound = WorkflowV2.boundRequest(original, n, responses);
    assertEquals(4, Json.parse(Json.text(bound, "body")).path("quantity").asInt());
    assertEquals("4", Json.text(bound.path("params").get(0), "value"));
    n.set("bindings", Json.arr().add(binding("login", "/number", "path", "host", "")));
    original.put("url", "http://{host}.invalid/unsafe");
    assertThrows(Exception.class, () -> WorkflowV2.boundRequest(original, n, responses));
  }

  @Test
  void missingBranchSourceStopsBeforeMutationAndStaleReviewDenied() throws Exception {
    ObjectNode p = plan();
    p.put("entry", "create");
    ((ObjectNode) p.path("nodes").get(1)).put("onFailure", "login");
    var review = engine.workflow.prepare(p, workspace());
    var w = workspace();
    ((ObjectNode) w.path("requests").get(0)).put("body", "{\"changed\":true}");
    String stale = Json.text(review, "ticket");
    assertThrows(Exception.class, () -> engine.workflow.start(stale, p, w));
    assertEquals(0, posts.get());
    review = engine.workflow.prepare(p, workspace());
    engine.workflow.start(Json.text(review, "ticket"), p, workspace());
    for (int i = 0; i < 500 && engine.workflow.busy.get(); i++) Thread.sleep(10);
    assertEquals("error", Json.text(engine.workflow.snapshot(), "state"));
    assertEquals(0, posts.get());
  }

  @Test
  void actualFalseIfFollowsFalseRouteWithoutSending() throws Exception {
    ObjectNode p = plan();
    ((ObjectNode) p.path("nodes").get(3)).put("type", "if");
    JsonNode result = run(p, workspace());
    assertEquals("failed", Json.text(result, "state"));
    assertEquals("branch-false", Json.text(result.path("rows").get(4), "outcome"));
    assertEquals(54, result.path("rows").get(4).path("actual").asInt());
    assertEquals(49, result.path("rows").get(4).path("expected").asInt());
    assertEquals(4, result.path("attempts").asInt());
    assertEquals(2, posts.get());
  }

  @Test
  void hostilePathDataEncodedAtFrozenHostAndSecretStringsOmitted() throws Exception {
    ObjectNode n = node("poll", "poll", "", "");
    ((ArrayNode) n.path("bindings")).add(binding("create", "/id", "path", "orderId", ""));
    var responses = new java.util.HashMap<String, JsonNode>();
    responses.put(
      "create",
      Json.obj().put("body", "{\"id\":\"https://elsewhere.invalid/escape?x=1#f\"}")
    );
    ObjectNode bound = WorkflowV2.boundRequest(workspace().path("requests").get(2), n, responses);
    assertTrue(
      Json.text(bound, "url").startsWith(
        base + "/orders/https%3A%2F%2Felsewhere.invalid%2Fescape%3Fx%3D1%23f"
      )
    );
    assertEquals("127.0.0.1", URI.create(Json.text(bound, "url")).getHost());
  }

  @Test
  void cancelDuringPollWaitNoEarlierPostReplay() throws Exception {
    ObjectNode p = plan();
    ((ObjectNode) p.path("nodes").get(2)).put("waitMs", 1000);
    var review = engine.workflow.prepare(p, workspace());
    engine.workflow.start(Json.text(review, "ticket"), p, workspace());
    for (int i = 0; i < 500 && reads.get() == 0; i++) Thread.sleep(5);
    engine.workflow.cancel();
    for (int i = 0; i < 500 && engine.workflow.busy.get(); i++) Thread.sleep(5);
    assertEquals("cancelled", Json.text(engine.workflow.snapshot(), "state"));
    assertEquals(2, posts.get());
    assertEquals(1, reads.get());
  }

  @Test
  void typedAndLegacyLayoutsPersistWithoutExecution() throws Exception {
    ObjectNode p = plan();
    p.set("layout", Json.obj().set("poll", Json.obj().put("x", 370).put("y", 375)));
    WorkflowScenario.save(engine.store, p);
    assertEquals(
      375,
      WorkflowScenario.load(engine.store)
        .path("scenario")
        .path("layout")
        .path("poll")
        .path("y")
        .asInt()
    );
    assertEquals(0, posts.get());
    ((ObjectNode) p.path("layout").path("poll")).put("x", 5001);
    assertThrows(Exception.class, () -> WorkflowScenario.validate(p));
    ObjectNode legacy = WorkflowScenarioTest.scenario();
    legacy.set("layout", Json.obj().set("first", Json.obj().put("x", 55).put("y", 115)));
    WorkflowScenario.save(engine.store, legacy);
    assertEquals(55, WorkflowScenario.load(engine.store).at("/scenario/layout/first/x").asInt());
  }
}
