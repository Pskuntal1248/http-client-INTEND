package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;

/** Launches the local Python agent orchestration layer for one chat step. The layer is read-only: no network, secrets, files or project code. Java owns transport, per-turn review and execution. */
final class PythonAgent {

  static ProcessBuilder interpreter(String code) {
    if (java.io.File.separatorChar != '\\') return new ProcessBuilder("python3", "-I", "-c", code);
    // Windows reconstructs argv from a command line. Keep quotes and newlines in
    // the bundled script out of argv. Request data travels exclusively on stdin.
    String encoded = java.util.Base64.getEncoder().encodeToString(code.getBytes(StandardCharsets.UTF_8));
    return new ProcessBuilder("python.exe", "-I", "-X", "utf8", "-c",
      "import base64;exec(base64.b64decode('" + encoded + "'))");
  }

  static JsonNode investigateReport(String report) throws Exception {
    ObjectNode input = Json.obj().put("sourceTreeAnalysis", report).put("task", "project");
    ObjectNode call = Json.obj().put("id", "local-project").put("type", "function");
    call.set("function", Json.obj().put("name", "inspect_project").put("arguments", "{}"));
    input.set("reply", Json.obj().set("tool_calls", Json.arr().add(call)));
    JsonNode result = step(input).path("steps").get(0).path("result");
    Json.require(!result.has("error"), "Reviewed project report refused");
    return result;
  }

  static JsonNode step(ObjectNode input) throws Exception {
    String code;
    try (var in = PythonAgent.class.getResourceAsStream("/agent/intend_chat.py")) {
      Json.require(in != null, "Python agent layer missing");
      code = new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
    Process p = PythonAgent.interpreter(code)
      .redirectError(ProcessBuilder.Redirect.DISCARD)
      .start();
    try {
      try (var out = p.getOutputStream()) {
        out.write(Json.M.writeValueAsBytes(input));
      }
      var reading = CompletableFuture.supplyAsync(() -> {
        try {
          return p.getInputStream().readNBytes(1048576 + 1);
        } catch (java.io.IOException error) {
          throw new CompletionException(error);
        }
      });
      Json.require(p.waitFor(10, TimeUnit.SECONDS), "Python agent layer timed out");
      byte[] output = reading.get(2, TimeUnit.SECONDS);
      Json.require(
        p.exitValue() == 0 && output.length <= 1048576,
        "Python agent layer refused the step"
      );
      JsonNode result = Json.M.readTree(output);
      Json.require(result.isObject() && !result.has("error"), "Python agent layer error");
      return result;
    } finally {
      p.destroyForcibly();
    }
  }
}
