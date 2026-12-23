package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import java.io.*;
import java.nio.charset.*;
import java.security.*;
import java.util.concurrent.*;

/** One saved AI workbench request,interactive exact-payload approval. No agent tools. */
final class CliAi {

  static String fingerprint(JsonNode review) throws Exception {
    var disclosure = Json.obj()
      .put("endpoint", Json.text(review, "endpoint"))
      .put("provider", Json.text(review, "provider"))
      .put("credential", Json.text(review, "credential"));
    disclosure.set("payload", review.path("payload"));
    return java.util.HexFormat.of().formatHex(
      MessageDigest.getInstance("SHA-256").digest(Json.M.writeValueAsBytes(disclosure))
    );
  }

  static String approvalLine(BufferedReader input) throws Exception {
    StringBuilder line = new StringBuilder();
    for (int c; (c = input.read()) != -1; ) {
      if (c == '\n') break;
      if (c == '\r') continue;
      if (line.length() >= 80) return "";
      line.append((char) c);
    }
    return line.toString();
  }

  static int run(
    Runtime runtime,
    JsonNode request,
    String token,
    BufferedReader input,
    PrintStream output,
    PrintStream error
  ) throws Exception {
    Json.require(
      Json.text(request, "protocol").equals("ai"),
      "ai-run needs saved AI request,not HTTP or agent tools"
    );
    ExecutorService worker = Executors.newSingleThreadExecutor();
    Future<JsonNode> future = worker.submit(() -> {
      var args = Json.obj();
      args.set("input", Json.obj().set("request", request));
      return runtime.dispatch("ai_workbench_send", args, token);
    });
    try {
      long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(130);
      JsonNode review = null;
      while (!future.isDone()) {
        var r = runtime.dispatch("poll_model_review", Json.obj(), token);
        if (r.path("waiting").asBoolean()) {
          review = r;
          break;
        }
        Json.require(System.nanoTime() < deadline, "CLI model review did not become available");
        Thread.sleep(20);
      }
      if (review == null) {
        future.get();
        throw new IllegalArgumentException("No model review available;no CLI approval sent");
      }
      String hash = fingerprint(review);
      error.println(
        "EXACT AI DISCLOSURE - may contain private prompts. Review destination,payload and possible provider charges. Session key is hidden. No tools/retries/fallback."
      );
      error.println(review.toPrettyString());
      error.println(
        "To send this exact turn,type APPROVE " +
          hash +
          " on one line. Anything else/EOF declines.120second review expiry applies."
      );
      ExecutorService approvalReader = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "cli-approval-input");
        t.setDaemon(true);
        return t;
      });
      String line;
      try {
        Future<String> approval = approvalReader.submit(() -> approvalLine(input));
        try {
          line = approval.get(
            Math.max(1, review.path("expiresAt").asLong() - System.currentTimeMillis()),
            TimeUnit.MILLISECONDS
          );
        } catch (TimeoutException expired) {
          line = "";
        }
      } finally {
        approvalReader.shutdownNow();
      }
      boolean approved = ("APPROVE " + hash).equals(line);
      runtime.dispatch(
        "approve_model_review",
        Json.obj().put("id", Json.text(review, "id")).put("approved", approved),
        token
      );
      if (!approved) {
        try {
          future.get(5, TimeUnit.SECONDS);
        } catch (Exception ignored) {}
        error.println("Declined. No new model call sent.");
        return 3;
      }
      JsonNode result = future.get(100, TimeUnit.SECONDS);
      error.println(
        "Model response may contain private data. stdout receives actual local result;no file/upload. Completion is not provider/schema/business success assurance."
      );
      output.println(result.toPrettyString());
      boolean failed = false;
      for (JsonNode test : result.path("tests"))
        if (!test.path("passed").asBoolean()) failed = true;
      return failed ? 2 : 0;
    } finally {
      runtime.dispatch("cancel_agent", Json.obj(), token);
      future.cancel(true);
      worker.shutdownNow();
    }
  }
}
