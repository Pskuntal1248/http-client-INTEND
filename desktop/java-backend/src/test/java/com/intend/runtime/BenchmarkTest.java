package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class BenchmarkTest {

  static com.fasterxml.jackson.databind.JsonNode runReviewed(
    Engine engine,
    com.fasterxml.jackson.databind.node.ObjectNode args
  ) throws Exception {
    args.put("ticket", Json.text(engine.benchmark.prepare(args), "ticket"));
    return engine.benchmark.run(args);
  }

  @TempDir
  Path temp;

  @Test
  void boundedReviewedSamplesAndRedactedReport() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      AtomicInteger calls = new AtomicInteger();
      server.createContext("/sample", x -> {
        calls.incrementAndGet();
        byte[] bytes = "PRIVATE_FIXTURE_BODY".getBytes();
        x.sendResponseHeaders(200, bytes.length);
        x.getResponseBody().write(bytes);
        x.close();
      });
      server.start();
      try {
        var r = new RuntimeTest().req("/sample");
        r.put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/sample");
        var args = Json.obj().put("count", 3).put("approved", false);
        args.set("request", r);
        args.set("environment", Json.empty().path("environments").get(0));
        assertThrows(Exception.class, () -> runReviewed(engine, args));
        assertEquals(0, calls.get());
        args.put("approved", true);
        var report = runReviewed(engine, args);
        assertEquals(3, calls.get());
        assertEquals(3, report.path("samples").size());
        assertEquals(3, report.path("completedTransports").asInt());
        assertTrue(report.has("p95Ms"));
        assertFalse(report.toString().contains("PRIVATE_FIXTURE_BODY"));
        assertFalse(report.toString().contains("http://"));
        args.put("count", 21);
        assertThrows(Exception.class, () -> runReviewed(engine, args));
        assertEquals(3, calls.get());
        r.put("method", "POST");
        args.put("count", 1);
        assertThrows(Exception.class, () -> runReviewed(engine, args));
        assertEquals(3, calls.get());
      } finally {
        server.stop(0);
      }
    }
  }

  @Test
  void concurrentOverlapMetricsAndCredentialIdentity() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      ExecutorService pool = Executors.newCachedThreadPool();
      server.setExecutor(pool);
      AtomicInteger current = new AtomicInteger(),
        peak = new AtomicInteger(),
        calls = new AtomicInteger(),
        auth = new AtomicInteger();
      server.createContext("/parallel", x -> {
        int n = current.incrementAndGet();
        peak.accumulateAndGet(n, Math::max);
        calls.incrementAndGet();
        if (
          "Bearer fixture-secret".equals(x.getRequestHeaders().getFirst("Authorization"))
        ) auth.incrementAndGet();
        try {
          Thread.sleep(150);
        } catch (Exception ignored) {}
        byte[] body = "PRIVATE".getBytes();
        x.sendResponseHeaders(503, body.length);
        x.getResponseBody().write(body);
        x.close();
        current.decrementAndGet();
      });
      server.start();
      try {
        var r = new RuntimeTest().req("/parallel");
        r.put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/parallel");
        ((com.fasterxml.jackson.databind.node.ObjectNode) r.path("auth")).put("kind", "bearer");
        engine.secrets.put("request:" + Json.text(r, "id") + ":auth", "fixture-secret");
        var args = Json.obj().put("count", 8).put("concurrency", 4).put("approved", true);
        args.set("request", r);
        args.set("environment", Json.empty().path("environments").get(0));
        var report = runReviewed(engine, args);
        assertEquals(8, calls.get());
        assertEquals(8, auth.get());
        assertTrue(peak.get() > 1 && peak.get() <= 4, "must overlap within bound");
        assertEquals(8, report.path("httpErrorStatuses").asInt());
        assertEquals(0, report.path("transportFailures").asInt());
        assertTrue(
          report.has("p90Ms") && report.has("p99Ms") && report.path("bytesPerSecond").asDouble() > 0
        );
        assertFalse(
          report.toString().contains("PRIVATE") || report.toString().contains("fixture-secret")
        );
        args.put("concurrency", 5);
        assertThrows(Exception.class, () -> runReviewed(engine, args));
        assertEquals(8, calls.get());
      } finally {
        server.stop(0);
        pool.shutdownNow();
      }
    }
  }

  @Test
  void concurrentCancelStopsFutureAttemptsAndGuardsMutation() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      ExecutorService pool = Executors.newCachedThreadPool();
      server.setExecutor(pool);
      AtomicInteger calls = new AtomicInteger();
      server.createContext("/slow", x -> {
        calls.incrementAndGet();
        try {
          Thread.sleep(1000);
          x.sendResponseHeaders(200, 0);
          x.close();
        } catch (Exception ignored) {}
      });
      server.start();
      try {
        var r = new RuntimeTest().req("/slow");
        r.put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/slow");
        var args = Json.obj().put("count", 20).put("concurrency", 4).put("approved", true);
        args.set("request", r);
        args.set("environment", Json.empty().path("environments").get(0));
        var result = CompletableFuture.supplyAsync(() -> {
          try {
            return runReviewed(engine, args);
          } catch (Exception e) {
            throw new CompletionException(e);
          }
        });
        long until = System.nanoTime() + 3_000_000_000L;
        while (calls.get() == 0 && System.nanoTime() < until) Thread.sleep(10);
        engine.benchmark.cancel();
        var report = result.get(5, TimeUnit.SECONDS);
        assertTrue(report.path("cancelled").asBoolean());
        assertTrue(calls.get() <= 4);
        assertFalse(engine.benchmark.busy.get());
        assertTrue(engine.benchmark.active.isEmpty());
        r.put("useSessionCookies", true);
        assertThrows(Exception.class, () -> runReviewed(engine, args));
        r.put("useSessionCookies", false);
        ((com.fasterxml.jackson.databind.node.ArrayNode) r.path("captures")).add(
          Json.obj().put("key", "x").put("value", "/x").put("enabled", true).put("secret", true)
        );
        assertThrows(Exception.class, () -> runReviewed(engine, args));
      } finally {
        server.stop(0);
        pool.shutdownNow();
      }
    }
  }

  @Test
  void targetRateSpacesAndCountsSlotsWithoutQueue() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      ExecutorService pool = Executors.newCachedThreadPool();
      server.setExecutor(pool);
      java.util.List<Long> times = new java.util.concurrent.CopyOnWriteArrayList<>();
      server.createContext("/rate", x -> {
        times.add(System.nanoTime());
        try {
          Thread.sleep(300);
          x.sendResponseHeaders(200, 0);
          x.close();
        } catch (Exception ignored) {}
      });
      server.start();
      try {
        var r = new RuntimeTest().req("/rate");
        r.put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/rate");
        var args = Json.obj()
          .put("approved", true)
          .put("rateShaped", true)
          .put("targetRps", 20)
          .put("maxDurationSeconds", 5)
          .put("count", 10)
          .put("concurrency", 1);
        args.set("request", r);
        args.set("environment", Json.empty().path("environments").get(0));
        var report = runReviewed(engine, args);
        assertEquals(10, report.path("scheduledSlots").asInt());
        assertTrue(report.path("droppedSlots").asInt() > 0);
        assertEquals(
          10,
          report.path("completedSamples").asInt() + report.path("droppedSlots").asInt()
        );
        assertEquals(times.size(), report.path("startedAttempts").asInt());
        assertEquals("complete", Json.text(report, "state"));
        assertTrue(times.size() < 10);
        for (int i = 1; i < times.size(); i++) assertTrue(
          times.get(i) - times.get(i - 1) > 200_000_000L
        );
        args.put("targetRps", 0);
        int calls = times.size();
        assertThrows(Exception.class, () -> runReviewed(engine, args));
        assertEquals(calls, times.size());
        args.put("targetRps", 100).put("count", 1001);
        assertThrows(Exception.class, () -> runReviewed(engine, args));
      } finally {
        server.stop(0);
        pool.shutdownNow();
      }
    }
  }

  @Test
  void targetRateDeadlineReportsUnstartedSlots() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      server.createContext("/fast", x -> {
        x.sendResponseHeaders(200, -1);
        x.close();
      });
      server.start();
      try {
        var r = new RuntimeTest().req("/fast");
        r.put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/fast");
        var args = Json.obj()
          .put("approved", true)
          .put("rateShaped", true)
          .put("targetRps", 2)
          .put("maxDurationSeconds", 1)
          .put("count", 1000)
          .put("concurrency", 2);
        args.set("request", r);
        args.set("environment", Json.empty().path("environments").get(0));
        var report = runReviewed(engine, args);
        assertEquals("incomplete", Json.text(report, "state"));
        assertTrue(report.path("unstartedSlots").asInt() >= 997);
        assertTrue(report.path("scheduledSlots").asInt() <= 3);
        assertFalse(engine.benchmark.busy.get());
      } finally {
        server.stop(0);
      }
    }
  }

  @Test
  void targetRateFullWorkerBoundActualOverlap() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      ExecutorService pool = Executors.newCachedThreadPool();
      server.setExecutor(pool);
      AtomicInteger current = new AtomicInteger(),
        peak = new AtomicInteger(),
        calls = new AtomicInteger();
      server.createContext("/eight", x -> {
        calls.incrementAndGet();
        peak.accumulateAndGet(current.incrementAndGet(), Math::max);
        try {
          Thread.sleep(300);
          x.sendResponseHeaders(200, -1);
          x.close();
        } catch (Exception ignored) {
        } finally {
          current.decrementAndGet();
        }
      });
      server.start();
      try {
        var r = new RuntimeTest().req("/eight");
        r.put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/eight");
        var args = Json.obj()
          .put("approved", true)
          .put("rateShaped", true)
          .put("targetRps", 100)
          .put("maxDurationSeconds", 5)
          .put("count", 40)
          .put("concurrency", 8);
        args.set("request", r);
        args.set("environment", Json.empty().path("environments").get(0));
        var report = runReviewed(engine, args);
        assertEquals("complete", Json.text(report, "state"));
        assertEquals(
          40,
          report.path("completedSamples").asInt() + report.path("droppedSlots").asInt()
        );
        assertTrue(peak.get() > 1 && peak.get() <= 8);
        assertTrue(report.path("droppedSlots").asInt() > 0);
        assertEquals(calls.get(), report.path("completedSamples").asInt());
      } finally {
        server.stop(0);
        pool.shutdownNow();
      }
    }
  }

  @Test
  void targetRateLargerRunRetainsReportAcrossEngineHistoryPruning() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      AtomicInteger calls = new AtomicInteger();
      server.createContext("/many", x -> {
        calls.incrementAndGet();
        x.sendResponseHeaders(200, -1);
        x.close();
      });
      server.start();
      try {
        var r = new RuntimeTest().req("/many");
        r.put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/many");
        var args = Json.obj()
          .put("approved", true)
          .put("rateShaped", true)
          .put("targetRps", 100)
          .put("maxDurationSeconds", 10)
          .put("count", 120)
          .put("concurrency", 8);
        args.set("request", r);
        args.set("environment", Json.empty().path("environments").get(0));
        var report = runReviewed(engine, args);
        assertEquals("complete", Json.text(report, "state"));
        assertEquals(
          120,
          report.path("completedSamples").asInt() + report.path("droppedSlots").asInt()
        );
        assertEquals(calls.get(), report.path("samples").size());
        assertTrue(calls.get() > 20);
      } finally {
        server.stop(0);
      }
    }
  }

  @Test
  void resolvedDestinationReviewPinsAndRejectsChangedEnvironment() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      var r = new RuntimeTest().req("/");
      r.put("url", "{{BASE}}/sample?private=value");
      var env = Json.empty().path("environments").get(0).deepCopy();
      ((com.fasterxml.jackson.databind.node.ArrayNode) env.path("values")).add(
        Json.obj()
          .put("key", "BASE")
          .put("value", "http://127.0.0.1:9999")
          .put("enabled", true)
          .put("secret", false)
      );
      var args = Json.obj().put("count", 1).put("concurrency", 1).put("approved", true);
      args.set("request", r);
      args.set("environment", env);
      var review = engine.benchmark.prepare(args);
      assertEquals("http://127.0.0.1:9999/sample", Json.text(review, "destination"));
      assertFalse(review.toString().contains("private=value"));
      args.put("ticket", Json.text(review, "ticket"));
      ((com.fasterxml.jackson.databind.node.ObjectNode) env.path("values").get(0)).put(
        "value",
        "http://127.0.0.1:9998"
      );
      assertThrows(Exception.class, () -> engine.benchmark.run(args));
      assertTrue(engine.benchmark.active.isEmpty());
      assertThrows(Exception.class, () -> engine.benchmark.run(args));
    }
  }

  @Test
  void warmupSeparateMetricsReviewAndBounds() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      AtomicInteger calls = new AtomicInteger();
      server.createContext("/warm", x -> {
        int n = calls.incrementAndGet();
        byte[] bytes = (n <= 2 ? "WARMUP_PRIVATE" : "MEASURED_PRIVATE").getBytes();
        x.sendResponseHeaders(n == 1 ? 503 : 200, bytes.length);
        x.getResponseBody().write(bytes);
        x.close();
      });
      server.start();
      try {
        var r = new RuntimeTest().req("/warm");
        r.put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/warm");
        var args = Json.obj().put("count", 3).put("warmupCount", 2).put("approved", true);
        args.set("request", r);
        args.set("environment", Json.empty().path("environments").get(0));
        var report = runReviewed(engine, args);
        assertEquals(5, calls.get());
        assertEquals(2, report.path("warmupCompleted").asInt());
        assertEquals(1, report.path("warmupFailures").asInt());
        assertEquals(3, report.path("samples").size());
        assertEquals(0, report.path("httpErrorStatuses").asInt());
        assertFalse(report.toString().contains("PRIVATE"));
        assertEquals("complete", report.path("state").asText());
        var review = engine.benchmark.prepare(args);
        args.put("ticket", Json.text(review, "ticket")).put("warmupCount", 1);
        assertThrows(Exception.class, () -> engine.benchmark.run(args));
        assertEquals(5, calls.get());
        args.put("count", 20).put("warmupCount", 1);
        assertThrows(Exception.class, () -> runReviewed(engine, args));
        args.put("count", 1).put("warmupCount", 6);
        assertThrows(Exception.class, () -> runReviewed(engine, args));
        args.put("warmupCount", 1);
        r.put("useSessionCookies", true);
        assertThrows(Exception.class, () -> runReviewed(engine, args));
        assertEquals(5, calls.get());
      } finally {
        server.stop(0);
      }
    }
  }

  @Test
  void cancellationDuringWarmupDoesNotStartMeasurement() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      AtomicInteger calls = new AtomicInteger();
      server.createContext("/warm", x -> {
        calls.incrementAndGet();
        try {
          Thread.sleep(500);
          x.sendResponseHeaders(200, -1);
          x.close();
        } catch (Exception ignored) {}
      });
      server.start();
      try {
        var r = new RuntimeTest().req("/warm");
        r.put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/warm");
        var args = Json.obj().put("count", 3).put("warmupCount", 3).put("approved", true);
        args.set("request", r);
        args.set("environment", Json.empty().path("environments").get(0));
        var future = CompletableFuture.supplyAsync(() -> {
          try {
            return runReviewed(engine, args);
          } catch (Exception e) {
            throw new RuntimeException(e);
          }
        });
        long deadline = System.nanoTime() + 3_000_000_000L;
        while (calls.get() == 0 && System.nanoTime() < deadline) Thread.sleep(5);
        assertEquals("warmup", engine.benchmark.snapshot().path("phase").asText());
        engine.benchmark.cancel();
        var report = future.get(5, TimeUnit.SECONDS);
        assertEquals(1, calls.get());
        assertTrue(report.path("cancelled").asBoolean());
        assertEquals(0, report.path("completedSamples").asInt());
        assertFalse(engine.benchmark.busy.get());
      } finally {
        server.stop(0);
      }
    }
  }
}
