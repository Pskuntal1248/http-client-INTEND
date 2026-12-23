package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.file.*;
import java.util.*;

/** Direct Java CLI over the same isolated project/runtime, no shell execution or automatic sends. */
final class Cli {

  static int run(
    Runtime runtime,
    String[] args,
    InputStream input,
    PrintStream output,
    PrintStream error
  ) throws Exception {
    if (args.length >= 2 && args[1].equals("scenario-run")) return CliScenario.run(
      runtime,
      args,
      input,
      output,
      error
    );
    if (args.length >= 2 && args[1].equals("collection-run")) return CliCollection.run(
      runtime,
      args,
      input,
      output,
      error
    );
    List<String> flags = Arrays.asList(args);
    Json.require(
      args.length >= 2,
      "Usage: cli list|show|run|ai-run [--project ID] [--request ID] [--environment ID] [--allow-send] [--allow-mutation] [--unlock-stdin]"
    );
    String action = args[1];
    Json.require(Set.of("list", "show", "run", "ai-run").contains(action), "Unknown CLI action");
    Set<String> seen = new HashSet<>();
    for (int n = 2; n < args.length; n++) {
      String flag = args[n];
      Json.require(
        Set.of(
          "--project",
          "--request",
          "--environment",
          "--allow-send",
          "--allow-mutation",
          "--unlock-stdin"
        ).contains(flag),
        "Unknown CLI option: " + flag
      );
      Json.require(seen.add(flag), "Duplicate CLI option: " + flag);
      if (Set.of("--project", "--request", "--environment").contains(flag)) {
        Json.require(
          n + 1 < args.length && !args[n + 1].startsWith("--") && !args[n + 1].isBlank(),
          "Missing " + flag + " value"
        );
        n++;
      }
    }
    Json.require(
      action.equals("run") ||
        action.equals("ai-run") ||
        Collections.disjoint(
          seen,
          Set.of("--environment", "--allow-send", "--allow-mutation", "--unlock-stdin")
        ),
      "Send, environment and unlock options are only valid for run"
    );
    Json.require(
      !action.equals("list") || !seen.contains("--request"),
      "list does not accept --request"
    );
    String project = option(flags, "--project", "default"),
      requestId = option(flags, "--request", "");
    JsonNode loaded = runtime.dispatch(
        "load_workspace",
        Json.obj().put("projectId", project),
        null
      ),
      workspace = loaded.path("workspace");
    String token = Json.text(loaded, "sessionToken");
    if (action.equals("list")) {
      ArrayNode list = Json.arr();
      for (JsonNode r : workspace.path("requests"))
        list.add(
          Json.obj()
            .put("id", Json.text(r, "id"))
            .put("name", Json.text(r, "name"))
            .put("collection", Json.text(r, "collection"))
            .put("method", Json.text(r, "method"))
            .put("protocol", Json.text(r, "protocol"))
        );
      output.println(Json.M.writerWithDefaultPrettyPrinter().writeValueAsString(list));
      return 0;
    }
    JsonNode request = null;
    for (JsonNode r : workspace.path("requests"))
      if (Json.text(r, "id").equals(requestId)) request = r;
    Json.require(request != null, "Request ID not found in selected project");
    if (action.equals("show")) {
      output.println(Assistant.context(request, false).toPrettyString());
      return 0;
    }
    if (action.equals("ai-run")) {
      Json.require(
        Collections.disjoint(seen, Set.of("--environment", "--allow-send", "--allow-mutation")),
        "ai-run does not accept environment/send/mutation bypass flags;exact stdin approval required"
      );
      BufferedReader reader = new BufferedReader(
        new InputStreamReader(input, java.nio.charset.StandardCharsets.UTF_8)
      );
      if (flags.contains("--unlock-stdin")) {
        error.println(
          "Reading encryption password first from stdin;never arguments. Then exact model approval line."
        );
        String password = reader.readLine();
        Json.require(
          password != null && password.length() <= 1024,
          "Encryption password missing/too long"
        );
        runtime.dispatch("unlock_encrypted_secrets", Json.obj().put("password", password), token);
      }
      return CliAi.run(runtime, request, token, reader, output, error);
    }
    Json.require(flags.contains("--allow-send"), "run needs --allow-send. No request sent.");
    Json.require(
      Set.of("http", "graphql").contains(Json.text(request, "protocol")),
      "CLI run supports HTTP/GraphQL only, not live sessions"
    );
    boolean readOnly =
      Set.of("GET", "HEAD", "OPTIONS").contains(Json.text(request, "method")) &&
      !Json.text(request, "protocol").equals("graphql");
    Json.require(
      readOnly || flags.contains("--allow-mutation"),
      "Non-read-only method/GraphQL needs --allow-mutation after reviewing its effects. No request sent."
    );
    if (flags.contains("--unlock-stdin")) {
      error.println(
        "Reading encryption password from stdin. It is not an argument or saved. No secret readback."
      );
      BufferedReader reader = new BufferedReader(
        new InputStreamReader(input, java.nio.charset.StandardCharsets.UTF_8)
      );
      String password = reader.readLine();
      Json.require(
        password != null && password.length() <= 1024,
        "Encryption password missing or too long"
      );
      runtime.dispatch("unlock_encrypted_secrets", Json.obj().put("password", password), token);
    }
    JsonNode environment = null;
    String env = option(flags, "--environment", Json.text(request, "environmentId"));
    if (env.isBlank()) env = Json.text(workspace, "selectedEnvironment");
    for (JsonNode e : workspace.path("environments"))
      if (Json.text(e, "id").equals(env)) environment = e;
    Json.require(environment != null, "Request environment missing");
    ObjectNode start = Json.obj();
    start.set("request", request);
    if (workspace.has("extensions")) start.set("extensions", workspace.path("extensions"));
    start.set("environment", environment);
    String id = runtime.dispatch("start_request", start, token).asText();
    JsonNode result;
    long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(45);
    while (true) {
      result = runtime.dispatch("poll_run", Json.obj().put("id", id), token);
      if (!Set.of("connecting", "running").contains(Json.text(result, "state"))) break;
      if (System.nanoTime() > deadline) {
        runtime.dispatch("cancel_run", Json.obj().put("id", id), token);
        throw new IllegalArgumentException("CLI request timed out and was cancelled. No retry.");
      }
      Thread.sleep(30);
    }
    error.println(
      "Response may contain private data. stdout receives actual local response; no file/upload performed."
    );
    output.println(result.toPrettyString());
    boolean failed =
      !Json.text(result, "state").equals("complete") || result.path("status").asInt() >= 400;
    for (JsonNode test : result.path("tests")) if (!test.path("passed").asBoolean()) failed = true;
    return failed ? 2 : 0;
  }

  static String option(List<String> flags, String name, String fallback) {
    int at = flags.indexOf(name);
    if (at < 0) return fallback;
    Json.require(
      at + 1 < flags.size() && !flags.get(at + 1).startsWith("--"),
      "Missing " + name + " value"
    );
    return flags.get(at + 1);
  }
}
