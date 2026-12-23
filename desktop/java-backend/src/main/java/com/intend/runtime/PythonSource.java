package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ArrayNode;
import java.nio.charset.*;
import java.util.concurrent.*;

final class PythonSource {

  static JsonNode assistant(JsonNode request, JsonNode response) throws Exception {
    var projected = Json.obj()
      .put("method", Json.text(request, "method"))
      .put("protocol", Json.text(request, "protocol"))
      .put(
        "bodyPresent",
        !Json.text(request, "body").equals("[Excluded]") && !Json.text(request, "body").isBlank()
      )
      .put("authKind", Json.text(request, "authType"))
      .put("templatePresent", Json.text(request, "url").contains("{{"));
    var names = Json.arr();
    for (JsonNode h : request.path("headers")) names.add(Json.text(h, "key"));
    projected.set("headerNames", names);
    var context = Json.obj();
    context.set("request", projected);
    if (response.has("status") && response.has("body")) {
      String body = Json.text(response, "body");
      Json.require(
        body.getBytes(StandardCharsets.UTF_8).length <= 262144,
        "Python tool response bound256KB"
      );
      context.set(
        "response",
        Json.obj()
          .put("state", "complete")
          .put("status", response.path("status").asInt())
          .put("eventsPresent", false)
          .put("body", body)
      );
    }
    var input = Json.obj().put("operation", "inspect_api");
    input.set("context", context);
    return analyze(input);
  }

  static JsonNode inspect(Engine e, JsonNode args) throws Exception {
    JsonNode request = args.path("request");
    Json.validateRequest(request);
    var projected = Json.obj()
      .put("method", Json.text(request, "method"))
      .put("protocol", Json.text(request, "protocol"))
      .put("bodyPresent", !Json.text(request, "body").isBlank())
      .put("authKind", Json.text(request.path("auth"), "kind"))
      .put("templatePresent", Json.text(request, "url").contains("{{"));
    var names = Json.arr();
    for (JsonNode h : request.path("headers"))
      if (h.path("enabled").asBoolean()) names.add(Json.text(h, "key"));
    projected.set("headerNames", names);
    var context = Json.obj();
    context.set("request", projected);
    String runId = Json.text(args, "runId");
    if (!runId.isBlank()) {
      JsonNode run = e.run(runId).snapshot();
      Json.require(
        Json.text(run, "requestId").equals(Json.text(request, "id")),
        "Response does not belong to selected request"
      );
      Json.require(
        Json.text(run, "body").getBytes(StandardCharsets.UTF_8).length <= 262144,
        "Local Python response bound256KB"
      );
      context.set(
        "response",
        Json.obj()
          .put("state", Json.text(run, "state"))
          .put("status", run.path("status").asInt())
          .put("eventsPresent", !run.path("events").isEmpty())
          .put("body", Json.text(run, "body"))
      );
    }
    var data = Json.obj().put("operation", "inspect_api");
    data.set("context", context);
    return analyze(data);
  }

  static JsonNode analyze(JsonNode data) throws Exception {
    String text = Json.text(data, "text"),
      name = Json.text(data, "name");
    Json.require(
      text.getBytes(StandardCharsets.UTF_8).length <= 65536 && name.length() <= 500,
      "Source snippet exceeds bounds"
    );
    return name.toLowerCase(java.util.Locale.ROOT).endsWith(".java")
      ? JavaSource.analyze(name, text)
      : run(data);
  }

  static JsonNode analyzeTree(ArrayNode files) throws Exception {
    Json.require(files.size() <= 48, "Source tree analysis needs up to48 files");
    int total = 0;
    for (JsonNode f : files) total += Json.text(f, "text").getBytes(StandardCharsets.UTF_8).length;
    Json.require(total <= 1048576, "Source tree analysis input bound1MB");
    ArrayNode python = Json.arr();
    java.util.List<JsonNode> javaReports = new java.util.ArrayList<>();
    for (JsonNode f : files)
      if (
        Json.text(f, "name").toLowerCase(java.util.Locale.ROOT).endsWith(".java")
      ) javaReports.add(JavaSource.analyze(Json.text(f, "name"), Json.text(f, "text")));
      else python.add(f);
    var result = (com.fasterxml.jackson.databind.node.ObjectNode) run(
      Json.obj().put("operation", "analyze_tree").set("files", python)
    );
    result
      .put("engine", "reviewed-java-python-static-source-v1")
      .put("filesAnalyzed", result.path("filesAnalyzed").asInt() + javaReports.size());
    ArrayNode issues = Json.arr();
    for (JsonNode report : javaReports) {
      for (JsonNode route : report.path("routes")) {
        if (result.path("routes").size() >= 200) {
          result.put("routesBounded", true);
          break;
        }
        var r = (com.fasterxml.jackson.databind.node.ObjectNode) route.deepCopy();
        r.put("file", Json.text(report, "name"));
        ((ArrayNode) result.path("routes")).add(r);
      }
      if (report.path("routesBounded").asBoolean()) result.put("routesBounded", true);
      for (JsonNode issue : report.path("issues")) {
        if (issues.size() < 200) {
          var row = (com.fasterxml.jackson.databind.node.ObjectNode) issue.deepCopy();
          row.put("file", Json.text(report, "name"));
          issues.add(row);
        }
      }
    }
    result.set("javaIssues", issues);
    result.put("javaFilesAnalyzed", javaReports.size());
    ((ArrayNode) result.path("limits")).add(
      "Mixed report duplicate inventory currently covers Python routes only. Java: syntax-only Spring candidates with explicit imports,not full framework resolution. Inspect javaIssues;unsupported mappings omitted. No project code executed."
    );
    return result;
  }

  private static JsonNode run(JsonNode data) throws Exception {
    String code;
    try (var in = PythonSource.class.getResourceAsStream("/agent/intend_agent.py")) {
      Json.require(in != null, "Python source layer missing");
      code = new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
    Process p = new ProcessBuilder("python3", "-I", "-c", code)
      .redirectError(ProcessBuilder.Redirect.DISCARD)
      .start();
    try {
      try (var out = p.getOutputStream()) {
        out.write(Json.M.writeValueAsBytes(data));
      }
      var reading = CompletableFuture.supplyAsync(() -> {
        try {
          return p.getInputStream().readNBytes(256 * 1024 + 1);
        } catch (java.io.IOException error) {
          throw new CompletionException(error);
        }
      });
      Json.require(p.waitFor(5, TimeUnit.SECONDS), "Python source analysis timed out");
      byte[] output = reading.get(1, TimeUnit.SECONDS);
      Json.require(
        p.exitValue() == 0 && output.length <= 256 * 1024,
        "Python source analysis refused the input"
      );
      return Json.M.readTree(output);
    } finally {
      p.destroyForcibly();
    }
  }
}
