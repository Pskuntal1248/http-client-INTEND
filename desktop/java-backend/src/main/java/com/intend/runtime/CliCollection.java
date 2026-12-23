package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.xml.stream.*;

/** Headless collection assertions,explicit interactive exact-plan approval. No CI installation. */
final class CliCollection {

  static int run(
    Runtime runtime,
    String[] args,
    InputStream input,
    PrintStream output,
    PrintStream error
  ) throws Exception {
    Map<String, String> options = new HashMap<>();
    Set<String> flags = new HashSet<>();
    for (int i = 2; i < args.length; i++) {
      String k = args[i];
      Json.require(
        Set.of(
          "--project",
          "--collection",
          "--environment",
          "--format",
          "--continue-on-failure",
          "--unlock-stdin",
          "--contracts"
        ).contains(k),
        "Unknown collection option"
      );
      Json.require(flags.add(k), "Duplicate collection option");
      if (!Set.of("--continue-on-failure", "--unlock-stdin", "--contracts").contains(k)) {
        Json.require(
          ++i < args.length && !args[i].startsWith("--") && !args[i].isBlank(),
          "Missing collection option value"
        );
        options.put(k, args[i]);
      }
    }
    String collection = options.getOrDefault("--collection", "");
    Json.require(
      !collection.isBlank() && collection.length() <= 500,
      "Exact --collection required"
    );
    String format = options.getOrDefault("--format", "json");
    Json.require(Set.of("json", "junit").contains(format), "Format json or junit required");
    JsonNode loaded = runtime.dispatch(
        "load_workspace",
        Json.obj().put("projectId", options.getOrDefault("--project", "default")),
        null
      ),
      workspace = loaded.path("workspace");
    String token = Json.text(loaded, "sessionToken");
    BufferedReader reader = new BufferedReader(
      new InputStreamReader(input, StandardCharsets.UTF_8)
    );
    if (flags.contains("--unlock-stdin")) {
      error.println(
        "Encryption password first on stdin;then exact plan approval. Password never printed."
      );
      String password = reader.readLine();
      Json.require(
        password != null && password.length() <= 1024,
        "Missing/bounded encryption password required"
      );
      runtime.dispatch("unlock_encrypted_secrets", Json.obj().put("password", password), token);
    }
    List<JsonNode> requests = new ArrayList<>(),
      environments = new ArrayList<>();
    ArrayNode steps = Json.arr();
    for (JsonNode r : workspace.path("requests"))
      if (Json.text(r, "collection").equals(collection)) {
        Json.validateRequest(r);
        Reproduction.validate(r);
        Json.require(requests.size() < 100, "Headless collection supports at most100requests");
        Json.require(
          !r.path("useSessionCookies").asBoolean() && r.path("captures").isEmpty(),
          "Headless collection excludes session cookies/captures;use reviewed graph workflow for dependencies"
        );
        JsonNode env = null;
        String envId = options.getOrDefault(
          "--environment",
          Json.text(r, "environmentId").isBlank()
            ? Json.text(workspace, "selectedEnvironment")
            : Json.text(r, "environmentId")
        );
        Json.require(
          Json.text(r, "environmentId").isBlank() || Json.text(r, "environmentId").equals(envId),
          "Environment override conflicts with request binding"
        );
        for (JsonNode e : workspace.path("environments"))
          if (Json.text(e, "id").equals(envId)) env = e;
        Json.require(env != null, "Missing request environment");
        requests.add(r.deepCopy());
        environments.add(env.deepCopy());
        ObjectNode step = Json.obj().put("step", requests.size());
        step.set("request", r.deepCopy());
        step.set("environment", env.deepCopy());
        ObjectNode preflight = Json.obj();
        preflight.set("request", r);
        preflight.set("environment", env);
        preflight.set(
          "extensions",
          workspace.has("extensions") ? workspace.path("extensions") : Json.arr()
        );
        step.set("resolvedPreview", runtime.dispatch("collection_preflight", preflight, token));
        steps.add(step);
      }
    Json.require(!requests.isEmpty(), "Exact collection contains no requests");
    ArrayNode contracts = flags.contains("--contracts")
      ? CliContracts.load(
          runtime.root.project(options.getOrDefault("--project", "default")),
          requests
        )
      : null;
    ObjectNode plan = Json.obj()
      .put("kind", "headless-collection-plan-v1")
      .put("collection", collection)
      .put(
        "failurePolicy",
        flags.contains("--continue-on-failure") ? "continue" : "stop-on-first-failure"
      )
      .put("maximumRequests", requests.size())
      .put("overallDeadlineSeconds", 300)
      .put("perRequestDeadlineSeconds", 45)
      .put("format", format);
    plan.set("steps", steps);
    plan.set("extensions", workspace.has("extensions") ? workspace.path("extensions") : Json.arr());
    if (contracts != null) {
      plan.set("savedContracts", contracts);
      plan.put(
        "contractNotice",
        "Explicit response-body/header regression against frozen saved associations. Exact operation association is user-supplied,not inferred URL/wire/security truth. Both must pass;incomplete is failure. Specs/examples/paths below may be private. No full dialect/conformance guarantee."
      );
    }
    String approval = UUID.randomUUID().toString();
    error.println(
      "PRIVATE local execution plan. Review every destination,method,body,environment and assertion. May change server data or incur server costs. Resolved previews INCLUDE credentials and payload Base64. This stderr stream is private;do not capture or share it. Resolved target URL/query are pinned to this preview. Dynamic header/body/form values are generated afresh per send;server state/time/response are unverified. No redirects or automatic retries. No network before exact approval. Reports omit response/request values;stderr plan itself may be private."
    );
    error.println(plan.toPrettyString());
    error.println(
      "Type APPROVE " +
        approval +
        " on stdin for exactly this in-memory plan,or anything else to cancel."
    );
    String answer = reader.readLine();
    if (!("APPROVE " + approval).equals(answer)) {
      error.println("Cancelled. No requests sent.");
      return 3;
    }
    if (contracts != null) Json.require(
      contracts.equals(
        CliContracts.load(
          runtime.root.project(options.getOrDefault("--project", "default")),
          requests
        )
      ),
      "Saved contracts changed after approval;no requests sent"
    );
    for (int i = 0; i < requests.size(); i++) {
      ObjectNode check = Json.obj();
      check.set("request", requests.get(i));
      check.set("environment", environments.get(i));
      check.set(
        "extensions",
        workspace.has("extensions") ? workspace.path("extensions") : Json.arr()
      );
      Json.require(
        Json.text(
          runtime.dispatch("collection_preflight", check, token),
          "configurationFingerprint"
        ).equals(steps.get(i).path("resolvedPreview").path("configurationFingerprint").asText()),
        "Configuration changed after exact approval;no requests sent"
      );
    }
    ArrayNode results = Json.arr();
    long deadline = System.nanoTime() + 300_000_000_000L;
    boolean stopped = false;
    for (int i = 0; i < requests.size(); i++) {
      if (stopped || System.nanoTime() >= deadline) {
        results.add(
          Json.obj()
            .put("step", i + 1)
            .put("state", "skipped")
            .put("reason", stopped ? "prior-failure" : "collection-deadline")
        );
        continue;
      }
      ObjectNode row = Json.obj().put("step", i + 1);
      long started = System.nanoTime();
      String id = null;
      try {
        ObjectNode start = Json.obj();
        ObjectNode pinned = (ObjectNode) requests.get(i).deepCopy();
        pinned.put("url", steps.get(i).path("resolvedPreview").path("url").asText());
        pinned.set("params", Json.arr());
        start.set("request", pinned);
        start.set("environment", environments.get(i));
        start.set(
          "extensions",
          workspace.has("extensions") ? workspace.path("extensions") : Json.arr()
        );
        id = runtime.dispatch("start_request", start, token).asText();
        JsonNode run;
        long stepDeadline = Math.min(deadline, System.nanoTime() + 45_000_000_000L);
        while (true) {
          run = runtime.dispatch("poll_run", Json.obj().put("id", id), token);
          if (!Set.of("running", "connecting").contains(Json.text(run, "state"))) break;
          if (System.nanoTime() >= stepDeadline) {
            runtime.dispatch("cancel_run", Json.obj().put("id", id), token);
            throw new IllegalArgumentException("deadline");
          }
          Thread.sleep(20);
        }
        int count = run.path("tests").size(),
          passed = 0;
        for (JsonNode test : run.path("tests")) if (test.path("passed").asBoolean()) passed++;
        boolean failed =
          !Json.text(run, "state").equals("complete") ||
          run.path("status").asInt() >= 400 ||
          passed != count;
        if (contracts != null) {
          ObjectNode contract = CliContracts.check(contracts.get(i), run);
          row.set("contract", contract);
          if (!Json.text(contract, "state").equals("passed")) failed = true;
        }
        row
          .put("state", failed ? "failed" : "passed")
          .put("status", run.path("status").asInt())
          .put("assertions", count)
          .put("passedAssertions", passed)
          .put("transportComplete", Json.text(run, "state").equals("complete"));
      } catch (Exception failure) {
        if (id != null) try {
          runtime.dispatch("cancel_run", Json.obj().put("id", id), token);
        } catch (Exception ignored) {}
        row.put("state", "failed").put("reason", "local-start-transport-or-deadline-failure");
      }
      row.put("elapsedMs", (System.nanoTime() - started) / 1_000_000);
      results.add(row);
      if (
        Json.text(row, "state").equals("failed") && !flags.contains("--continue-on-failure")
      ) stopped = true;
    }
    int failed = 0,
      skipped = 0;
    for (JsonNode r : results) {
      if (Json.text(r, "state").equals("failed")) failed++;
      if (Json.text(r, "state").equals("skipped")) skipped++;
    }
    ObjectNode report = Json.obj()
      .put("kind", "headless-collection-results-v1")
      .put("requested", requests.size())
      .put("failed", failed)
      .put("skipped", skipped)
      .put("passed", requests.size() - failed - skipped)
      .put(
        "notice",
        "Metadata-only local observations;no request/response values or assertion expected values. No deployment,security,statistical or production verdict. Zero assertions can pass transport/status only."
      );
    if (contracts != null) report.put(
      "contractNotice",
      "Frozen explicitly saved response-body/header subsets only;no request/path/security/live schema validation or complete dialect guarantee. Incomplete is failure. No spec,operation,path,values or diagnostics included."
    );
    report.set("steps", results);
    output.println(format.equals("json") ? report.toPrettyString() : junit(report));
    return failed > 0 || skipped > 0 ? 2 : 0;
  }

  static String junit(JsonNode report) throws Exception {
    StringWriter out = new StringWriter();
    XMLStreamWriter xml = XMLOutputFactory.newFactory().createXMLStreamWriter(out);
    xml.writeStartDocument("UTF-8", "1.0");
    xml.writeStartElement("testsuite");
    xml.writeAttribute("name", "INTEND reviewed collection");
    xml.writeAttribute("tests", report.path("requested").asText());
    xml.writeAttribute("failures", report.path("failed").asText());
    xml.writeAttribute("skipped", report.path("skipped").asText());
    for (JsonNode step : report.path("steps")) {
      xml.writeStartElement("testcase");
      xml.writeAttribute("name", "step-" + step.path("step").asInt());
      xml.writeAttribute("time", Double.toString(step.path("elapsedMs").asDouble() / 1000));
      if (Json.text(step, "state").equals("skipped")) xml.writeEmptyElement("skipped");
      else if (Json.text(step, "state").equals("failed")) {
        xml.writeStartElement("failure");
        xml.writeAttribute(
          "message",
          "Observed transport,status,assertion or local execution failure;private details omitted"
        );
        xml.writeEndElement();
      }
      xml.writeEndElement();
    }
    xml.writeEndElement();
    xml.writeEndDocument();
    xml.close();
    return out.toString();
  }
}
