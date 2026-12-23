package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Interactive headless adapter over the same bounded graph engine. */
final class CliScenario {

  static int run(
    Runtime runtime,
    String[] args,
    InputStream input,
    PrintStream output,
    PrintStream error
  ) throws Exception {
    Map<String, String> values = new HashMap<>();
    Set<String> seen = new HashSet<>();
    for (int i = 2; i < args.length; i++) {
      String k = args[i];
      Json.require(
        Set.of("--project", "--library-id", "--format", "--unlock-stdin").contains(k) &&
          seen.add(k),
        "Unknown or duplicate scenario option"
      );
      if (!k.equals("--unlock-stdin")) {
        Json.require(
          ++i < args.length && !args[i].startsWith("--") && !args[i].isBlank(),
          "Missing scenario option value"
        );
        values.put(k, args[i]);
      }
    }
    String format = values.getOrDefault("--format", "json"),
      project = values.getOrDefault("--project", "default");
    Json.require(Set.of("json", "junit").contains(format), "Format json or junit required");
    JsonNode loaded = runtime.dispatch(
        "load_workspace",
        Json.obj().put("projectId", project),
        null
      ),
      workspace = loaded.path("workspace");
    String token = Json.text(loaded, "sessionToken");
    BufferedReader reader = new BufferedReader(
      new InputStreamReader(input, StandardCharsets.UTF_8)
    );
    if (seen.contains("--unlock-stdin")) {
      error.println(
        "Read existing encrypted-snapshot password first on stdin;never printed. Then exact scenario approval."
      );
      String password = reader.readLine();
      Json.require(
        password != null && password.length() <= 1024,
        "Missing/bounded password required"
      );
      runtime.dispatch("unlock_encrypted_secrets", Json.obj().put("password", password), token);
    }
    JsonNode scenario = load(runtime, token, values.get("--library-id"));
    ObjectNode prepare = Json.obj();
    prepare.set("scenario", scenario);
    prepare.set("workspace", workspace);
    JsonNode plan = runtime.dispatch("workflow_prepare", prepare, token);
    String approval = UUID.randomUUID().toString();
    error.println(
      "PRIVATE scenario plan. Review every reachable destination,request body,environment,condition,repeat,retry and maximum sends. Captures and generated values are runtime data,not known in advance. Session secrets are hidden but may be used. Server effects/costs cannot be undone. No traffic until exact approval. This is graph preparation,not collection no-send execution preflight;later credential/template/transport failures can occur after earlier effects. Never log/share private stderr. No unattended bypass,model calls or automatic saves."
    );
    error.println(plan.toPrettyString());
    error.println(
      "Type APPROVE " +
        approval +
        " on stdin for this exact scenario plan,or anything else to cancel."
    );
    if (!("APPROVE " + approval).equals(reader.readLine())) {
      runtime.dispatch("workflow_cancel", Json.obj(), token);
      error.println("Cancelled. No requests sent.");
      return 3;
    }
    // Saved input changes cannot silently execute the old approved copy.
    Json.require(
      load(runtime, token, values.get("--library-id")).equals(scenario),
      "Saved scenario changed after review;no requests sent"
    );
    JsonNode disk = runtime.root.project(project).load();
    Json.require(disk.equals(workspace), "Saved workspace changed after review;no requests sent");
    ObjectNode start = prepare.deepCopy().put("ticket", Json.text(plan, "ticket"));
    runtime.dispatch("workflow_start", start, token);
    JsonNode result;
    long deadline = System.nanoTime() + 310_000_000_000L;
    try {
      while (true) {
        result = runtime.dispatch("workflow_poll", Json.obj(), token);
        if (!Json.text(result, "state").equals("running")) break;
        if (System.nanoTime() > deadline) {
          runtime.dispatch("workflow_cancel", Json.obj(), token);
          throw new IllegalArgumentException(
            "Headless scenario deadline;cancel requested,already sent effects remain"
          );
        }
        Thread.sleep(25);
      }
    } catch (Exception e) {
      runtime.dispatch("workflow_cancel", Json.obj(), token);
      throw e;
    }
    ObjectNode report = report(result);
    output.println(format.equals("json") ? report.toPrettyString() : CliCollection.junit(report));
    return report.path("failed").asInt() > 0 || !Json.text(result, "state").equals("complete")
      ? 2
      : 0;
  }

  static JsonNode load(Runtime runtime, String token, String library) throws Exception {
    if (library == null) {
      JsonNode r = runtime.dispatch("workflow_load", Json.obj(), token);
      Json.require(
        r.path("found").asBoolean(),
        "No saved single-slot scenario;save one explicitly first"
      );
      return r.path("scenario");
    }
    JsonNode list = runtime.dispatch("workflow_library_list", Json.obj(), token);
    return runtime
      .dispatch(
        "workflow_library_load",
        Json.obj().put("id", library).put("revision", Json.text(list, "revision")),
        token
      )
      .path("scenario");
  }

  static ObjectNode report(JsonNode result) {
    ArrayNode steps = Json.arr();
    int failed = 0,
      skipped = 0;
    for (JsonNode row : result.path("rows")) {
      String state = Json.text(row, "outcome");
      state = state.equals("condition-false")
        ? "skipped"
        : state.equals("passed")
          ? "passed"
          : "failed";
      if (state.equals("failed")) failed++;
      if (state.equals("skipped")) skipped++;
      ObjectNode step = Json.obj()
        .put("step", steps.size() + 1)
        .put("state", state)
        .put("repeat", row.path("repeat").asInt())
        .put("retry", row.path("retry").asInt())
        .put("elapsedMs", row.path("elapsedMs").asLong());
      if (row.has("status")) step.put("status", row.path("status").asInt());
      steps.add(step);
    }
    if (!Json.text(result, "state").equals("complete")) {
      failed++;
      steps.add(
        Json.obj()
          .put("step", steps.size() + 1)
          .put("state", "failed")
          .put("reason", "scenario-incomplete")
      );
    }
    ObjectNode report = Json.obj()
      .put("kind", "headless-scenario-results-v1")
      .put("state", Json.text(result, "state"))
      .put("requested", steps.size())
      .put("attempts", result.path("attempts").asInt())
      .put("failed", failed)
      .put("skipped", skipped)
      .put("passed", steps.size() - failed - skipped)
      .put(
        "notice",
        "Metadata-only observed attempts/condition skips;unvisited branches are not counted. Any failed attempt makes exit2 even if recovered/retried. Complete traversal is not all assertions passed. No names,IDs,URLs,request/response/capture values. No CI,deployment,statistical or business verdict."
      );
    return report.set("steps", steps);
  }
}
