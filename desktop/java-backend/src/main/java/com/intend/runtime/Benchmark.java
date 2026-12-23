package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Reviewed bounded repeat and open-loop target-rate measurements. Not proof of production capacity. */
final class Benchmark {

  final Engine engine;
  final AtomicBoolean busy = new AtomicBoolean();
  volatile boolean cancelled;
  final Set<String> active = ConcurrentHashMap.newKeySet();
  volatile ObjectNode state = Json.obj().put("state", "idle");

  Benchmark(Engine e) {
    engine = e;
  }

  private String reviewTicket, reviewFingerprint, reviewUrl;
  private long reviewExpires;

  private String reviewFingerprint(JsonNode args) throws Exception {
    JsonNode request = args.path("request"),
      env = FolderVariables.environment(engine.store, request, args.path("environment"));
    return (
      engine.configurationFingerprint(request, env, new HashMap<>(engine.secrets)) +
      ":" +
      args.path("count") +
      ":" +
      args.path("concurrency") +
      ":" +
      args.path("rateShaped") +
      ":" +
      args.path("targetRps") +
      ":" +
      args.path("maxDurationSeconds") +
      ":" +
      args.path("warmupCount").asInt(0)
    );
  }

  synchronized ObjectNode prepare(JsonNode args) throws Exception {
    Json.require(!busy.get(), "Stop current benchmark first");
    reviewTicket = null;
    JsonNode request = args.path("request");
    Json.validateRequest(request);
    JsonNode env = FolderVariables.environment(engine.store, request, args.path("environment"));
    Map<String, String> values = new HashMap<>();
    engine.secrets.forEach((key, value) -> {
      if (key.startsWith("capture:")) values.put(key.substring(8), value);
    });
    values.putAll(TemplateValues.fresh());
    for (JsonNode row : env.path("values"))
      if (row.path("enabled").asBoolean(true)) {
        String key = Json.text(row, "key");
        values.put(
          key,
          row.path("secret").asBoolean() || Json.sensitive(key)
            ? engine.secrets.getOrDefault("env:" + Json.text(env, "id") + ":" + key, "")
            : Json.text(row, "value")
        );
      }
    reviewUrl = Json.url(
      Json.interpolate(Json.text(request, "url"), values),
      false
    ).toASCIIString();
    Json.require(
      !reviewUrl.contains("{{"),
      "Resolved URL contains template markers; choose a literal destination"
    );
    reviewFingerprint = reviewFingerprint(args);
    reviewTicket = UUID.randomUUID().toString();
    reviewExpires = System.currentTimeMillis() + 120000;
    java.net.URI uri = Json.url(reviewUrl, false);
    String destination = new java.net.URI(
      uri.getScheme(),
      null,
      uri.getHost(),
      uri.getPort(),
      uri.getPath(),
      null,
      null
    ).toASCIIString();
    return Json.obj()
      .put("ticket", reviewTicket)
      .put("destination", destination)
      .put("expiresAt", reviewExpires)
      .put(
        "notice",
        "Resolved host/path pinned for this run. Query values hidden;enabled params still resolve each attempt. Review those values locally. Redirects/retries disabled. Review expires after2minutes;configuration/session changes require new review."
      );
  }

  static ObjectNode latencyGroups(JsonNode samples) {
    Map<String, List<Long>> groups = new LinkedHashMap<>();
    for (String key : List.of("http2xx3xx", "http4xx5xx", "otherCompletedStatus"))
      groups.put(key, new ArrayList<>());
    for (JsonNode sample : samples)
      if (Json.text(sample, "state").equals("complete")) {
        int status = sample.path("status").asInt();
        groups
          .get(
            status >= 200 && status < 400
              ? "http2xx3xx"
              : status >= 400 && status < 600
                ? "http4xx5xx"
                : "otherCompletedStatus"
          )
          .add(sample.path("elapsedMs").asLong());
      }
    ObjectNode result = Json.obj();
    for (var entry : groups.entrySet()) {
      var times = entry.getValue();
      Collections.sort(times);
      ObjectNode row = Json.obj().put("count", times.size());
      if (!times.isEmpty()) {
        row.put("minMs", times.get(0)).put("maxMs", times.get(times.size() - 1));
        for (int percentile : List.of(50, 90, 95, 99))
          row.put(
            "p" + percentile + "Ms",
            times.get((int) Math.ceil((times.size() * percentile) / 100.0) - 1)
          );
      }
      result.set(entry.getKey(), row);
    }
    result.put(
      "note",
      "Nearest-rank observed completed-transport latencies grouped by status only.2xx/3xx is not business success;redirects are not followed. Failed/cancelled/incomplete transports,warmup,dropped/unstarted slots excluded. Empty group has no percentile,never zero. Existing aggregate percentiles include all completed statuses. Not statistical or production-capacity proof."
    );
    return result;
  }

  synchronized JsonNode snapshot() {
    return state.deepCopy();
  }

  void cancel() {
    cancelled = true;
    for (String id : active)
      try {
        engine.run(id).cancel("Benchmark cancelled");
      } catch (Exception ignored) {}
  }

  JsonNode run(JsonNode args) throws Exception {
    Json.require(args.path("approved").asBoolean(), "Review repeated traffic and approve first");
    Json.require(busy.compareAndSet(false, true), "Benchmark already running");
    cancelled = false;
    long start = System.nanoTime();
    try {
      String pinnedUrl;
      synchronized (this) {
        Json.require(
          reviewTicket != null &&
            reviewTicket.equals(Json.text(args, "ticket")) &&
            reviewExpires > System.currentTimeMillis(),
          "Review resolved benchmark destination first"
        );
        reviewTicket = null;
        Json.require(
          reviewFingerprint.equals(reviewFingerprint(args)),
          "Configuration or session changed after benchmark destination review"
        );
        pinnedUrl = reviewUrl;
      }
      JsonNode request = args.path("request").deepCopy(),
        environment = args.path("environment").deepCopy();
      ((ObjectNode) request).put("url", pinnedUrl);
      Json.validateRequest(request);
      Json.require(
        !Json.text(request.path("auth"), "kind").equals("digest"),
        "Digest challenge exchanges are excluded from benchmark counts"
      );
      Json.require(
        Json.text(request, "protocol").equals("http") &&
          Set.of("GET", "HEAD").contains(Json.text(request, "method")) &&
          !request.path("upload").isObject() &&
          Json.text(request, "body").isBlank() &&
          Set.of("", "raw").contains(Json.text(request, "bodyMode")),
        "Benchmark supports raw HTTP GET/HEAD without body/file only"
      );
      boolean shaped = args.path("rateShaped").asBoolean(false);
      double rate = args.path("targetRps").asDouble(0);
      int duration = args.path("maxDurationSeconds").asInt(60);
      if (shaped) Json.require(
        args.path("targetRps").isNumber() &&
          Double.isFinite(rate) &&
          rate >= 1 &&
          rate <= 100 &&
          args.path("maxDurationSeconds").isIntegralNumber() &&
          duration >= 1 &&
          duration <= 120,
        "Rate1..100RPS and duration1..120seconds"
      );
      int count = args.path("count").asInt();
      int concurrency = args.path("concurrency").asInt(1);
      Json.require(
        (!args.has("concurrency") || args.path("concurrency").isIntegralNumber()) &&
          concurrency >= 1 &&
          concurrency <= (shaped ? 8 : 4),
        "Concurrency1..4 repeat or1..8 rate-shaped"
      );
      if (concurrency > 1 || shaped) {
        Json.require(
          request.path("captures").isEmpty() && !request.path("useSessionCookies").asBoolean(),
          "Concurrent benchmark excludes captures and session cookies"
        );
      }
      Json.require(
        engine.runs.values().stream().noneMatch(Engine.Run::active),
        "Stop active requests before benchmark"
      );
      Json.require(
        !request.has("environmentId") ||
          Json.text(request, "environmentId").equals(Json.text(environment, "id")),
        "Benchmark environment does not match request binding"
      );
      Json.require(
        args.path("count").isIntegralNumber() && count >= 1 && count <= (shaped ? 1000 : 20),
        "Repeat count1..20 or rate-shaped1..1000"
      );
      Json.require(
        environment.isObject() && environment.path("values").isArray(),
        "Invalid benchmark environment"
      );
      int warmup = args.path("warmupCount").asInt(0);
      Json.require(
        (!args.has("warmupCount") || args.path("warmupCount").isIntegralNumber()) &&
          warmup >= 0 &&
          warmup <= 5 &&
          warmup + count <= (shaped ? 1000 : 20),
        "Warmup0..5 and combined attempts at most20 repeat/1000 target-rate"
      );
      if (warmup > 0) Json.require(
        request.path("captures").isEmpty() && !request.path("useSessionCookies").asBoolean(),
        "Warmup excludes captures and session cookies"
      );
      ((ObjectNode) request).put(
        "timeoutMs",
        Math.min(10000, request.path("timeoutMs").asInt(10000))
      );
      String configuration = engine.configurationFingerprint(
        request,
        FolderVariables.environment(engine.store, request, environment),
        new HashMap<>(engine.secrets)
      );
      ArrayNode samples = Json.arr();
      synchronized (this) {
        state = Json.obj()
          .put("state", "running")
          .put("requested", count)
          .put("completed", 0)
          .put("phase", warmup > 0 ? "warmup" : "measurement")
          .put("warmupRequested", warmup)
          .put("warmupCompleted", 0);
      }
      int warmupCompleted = 0,
        warmupFailures = 0;
      long warmupStart = System.nanoTime();
      for (int i = 0; i < warmup && !cancelled; i++) {
        if (System.nanoTime() - start >= (shaped ? duration : 60) * 1_000_000_000L) break;
        String id = engine.startBenchmark(request, environment);
        active.add(id);
        JsonNode sample;
        while (true) {
          if (
            cancelled || System.nanoTime() - start >= (shaped ? duration : 60) * 1_000_000_000L
          ) engine.run(id).cancel("Warmup cancelled or overall time limit");
          sample = engine.run(id).snapshot();
          if (!Set.of("running", "connecting").contains(Json.text(sample, "state"))) break;
          Thread.sleep(10);
        }
        active.remove(id);
        warmupCompleted++;
        synchronized (this) {
          state.put("warmupCompleted", warmupCompleted);
        }
        if (
          !Json.text(sample, "state").equals("complete") || sample.path("status").asInt() >= 400
        ) warmupFailures++;
      }
      double warmupSeconds = (System.nanoTime() - warmupStart) / 1e9;
      long measurementStart = System.nanoTime();
      synchronized (this) {
        state.put("warmupCompleted", warmupCompleted).put("phase", "measurement");
      }
      long scheduleStart = System.nanoTime();
      int next = 0,
        dropped = 0;
      Map<String, Integer> pending = new LinkedHashMap<>();
      while (next < count || !pending.isEmpty()) {
        Json.require(!engine.closed, "Project closed");
        boolean deadline = System.nanoTime() - start >= (shaped ? duration : 60) * 1_000_000_000L;
        if (cancelled || deadline) {
          for (String id : pending.keySet())
            engine
              .run(id)
              .cancel(cancelled ? "Benchmark cancelled" : "Benchmark overall time limit");
        }
        if (shaped) {
          long now = System.nanoTime();
          while (
            !cancelled &&
            !deadline &&
            next < count &&
            now - scheduleStart >= (long) ((next * 1_000_000_000.0) / rate)
          ) {
            int slot = ++next;
            if (
              now - scheduleStart >= (long) ((next * 1_000_000_000.0) / rate) ||
              pending.size() >= concurrency
            ) {
              dropped++;
              continue;
            }
            String id = engine.startBenchmark(request, environment);
            active.add(id);
            pending.put(id, slot);
          }
        } else while (!cancelled && !deadline && next < count && pending.size() < concurrency) {
          String id = engine.startBenchmark(request, environment);
          active.add(id);
          pending.put(id, ++next);
        }
        var iterator = pending.entrySet().iterator();
        while (iterator.hasNext()) {
          var entry = iterator.next();
          JsonNode run = engine.run(entry.getKey()).snapshot();
          if (Set.of("running", "connecting").contains(Json.text(run, "state"))) continue;
          int passed = 0;
          for (JsonNode test : run.path("tests")) if (test.path("passed").asBoolean()) passed++;
          samples.add(
            Json.obj()
              .put("sample", entry.getValue())
              .put("state", Json.text(run, "state"))
              .put("status", run.path("status").asInt())
              .put("elapsedMs", run.path("elapsedMs").asLong())
              .put("bytes", run.path("bytes").asLong())
              .put("assertions", run.path("tests").size())
              .put("passedAssertions", passed)
          );
          active.remove(entry.getKey());
          iterator.remove();
          synchronized (this) {
            state.put("completed", samples.size());
          }
        }
        if ((cancelled || deadline) && pending.isEmpty()) break;
        if (!pending.isEmpty() || (shaped && next < count)) Thread.sleep(shaped ? 2 : 20);
      }
      List<Long> times = new ArrayList<>();
      int httpErrors = 0,
        complete = 0,
        transportErrors = 0,
        assertionFailures = 0;
      long totalBytes = 0;
      for (JsonNode sample : samples) {
        if (sample.path("status").asInt() >= 400) httpErrors++;
        if (!Json.text(sample, "state").equals("complete")) transportErrors++;
        assertionFailures +=
          sample.path("assertions").asInt() - sample.path("passedAssertions").asInt();
        if (Json.text(sample, "state").equals("complete")) {
          complete++;
          times.add(sample.path("elapsedMs").asLong());
        }
        totalBytes += sample.path("bytes").asLong();
      }
      Collections.sort(times);
      double elapsed = (System.nanoTime() - measurementStart) / 1e9;
      ObjectNode report = Json.obj()
        .put(
          "kind",
          shaped
            ? "bounded-rate-shaped-benchmark-v1"
            : concurrency == 1
              ? "bounded-sequential-benchmark-v1"
              : "bounded-concurrent-benchmark-v1"
        )
        .put("measurementId", UUID.randomUUID().toString())
        .put("configurationFingerprint", configuration)
        .put("requestName", Json.text(request, "name"))
        .put("requested", count)
        .put("completedSamples", samples.size())
        .put("completedTransports", complete)
        .put("httpErrorStatuses", httpErrors)
        .put("cancelled", cancelled)
        .put("concurrency", concurrency)
        .put("targetRps", shaped ? rate : 0)
        .put("maxDurationSeconds", shaped ? duration : 60)
        .put("scheduledSlots", next)
        .put("droppedSlots", dropped)
        .put("unstartedSlots", count - next)
        .put("httpErrorRate", samples.isEmpty() ? 0 : (double) httpErrors / samples.size())
        .put(
          "transportFailureRate",
          samples.isEmpty() ? 0 : (double) transportErrors / samples.size()
        )
        .put("transportFailures", transportErrors)
        .put("assertionFailures", assertionFailures)
        .put("elapsedSeconds", elapsed)
        .put("totalBytes", totalBytes)
        .put("bytesPerSecond", totalBytes / Math.max(.001, elapsed))
        .put("completedTransportsPerSecond", complete / Math.max(.001, elapsed))
        .put("attemptsPerSecond", samples.size() / Math.max(.001, elapsed))
        .put(
          "state",
          cancelled
            ? "cancelled"
            : warmupCompleted == warmup && next == count && samples.size() + dropped == count
              ? "complete"
              : "incomplete"
        )
        .put(
          "note",
          "Bounded small sample,not production load capacity. Latencies only from completed transports;HTTP error statuses are separate from transport completion. Warmup attempts sequential and excluded from samples/latency/throughput,sharing the overall deadline and total attempt cap. Warmup HTTP failures do not abort measurement;review warmupFailures. No automatic retry. Rate-shaped slots at targetRps are dropped when worker cap is full or scheduler is at least one interval late; dropped slots are not HTTP attempts. Scheduler jitter/client capacity affect achieved rate. Unstarted slots mean deadline/cancellation. Not a production-capacity or statistical regression proof."
        );
      report
        .put("warmupRequested", warmup)
        .put("warmupCompleted", warmupCompleted)
        .put("warmupFailures", warmupFailures)
        .put("warmupSeconds", warmupSeconds)
        .put("warmupPolicy", "sequential-before-measurement-no-retries")
        .put("totalElapsedSeconds", (System.nanoTime() - start) / 1e9)
        .put("startedAttempts", samples.size())
        .put("rateLimited", shaped)
        .put("schedulerPolicy", shaped ? "open-loop-drop-no-queue" : "bounded-closed-loop");
      report.set("samples", samples);
      report.set("latencyByStatus", latencyGroups(samples));
      if (!times.isEmpty()) report
        .put("p90Ms", times.get((int) Math.ceil(times.size() * .9) - 1))
        .put("p99Ms", times.get((int) Math.ceil(times.size() * .99) - 1))
        .put("p50Ms", times.get((int) Math.ceil(times.size() * .5) - 1))
        .put("p95Ms", times.get((int) Math.ceil(times.size() * .95) - 1))
        .put("minMs", times.get(0))
        .put("maxMs", times.get(times.size() - 1));
      synchronized (this) {
        state = report.deepCopy();
      }
      return report;
    } catch (Exception error) {
      synchronized (this) {
        state = Json.obj()
          .put("state", "error")
          .put("message", "Benchmark stopped. No automatic retry.");
      }
      throw error;
    } finally {
      for (String id : active)
        try {
          engine.run(id).cancel("Benchmark stopped");
        } catch (Exception ignored) {}
      active.clear();
      busy.set(false);
    }
  }
}
