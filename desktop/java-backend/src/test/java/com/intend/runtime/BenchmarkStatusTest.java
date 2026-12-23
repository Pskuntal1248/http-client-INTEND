package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class BenchmarkStatusTest {

  @TempDir
  Path temp;

  @Test
  void populationsExcludeFailedAndEmptyNeverInventsZero() {
    var samples = Json.arr();
    for (int n : new int[] { 100, 200, 300 })
      samples.add(Json.obj().put("state", "complete").put("status", 200).put("elapsedMs", n));
    samples.add(Json.obj().put("state", "complete").put("status", 503).put("elapsedMs", 2));
    samples.add(Json.obj().put("state", "error").put("status", 503).put("elapsedMs", 900));
    samples.add(Json.obj().put("state", "cancelled").put("status", 0).put("elapsedMs", 1));
    var result = Benchmark.latencyGroups(samples);
    assertEquals(3, result.at("/http2xx3xx/count").asInt());
    assertEquals(200, result.at("/http2xx3xx/p50Ms").asInt());
    assertEquals(300, result.at("/http2xx3xx/p95Ms").asInt());
    assertEquals(1, result.at("/http4xx5xx/count").asInt());
    assertEquals(2, result.at("/http4xx5xx/p99Ms").asInt());
    assertEquals(0, result.at("/otherCompletedStatus/count").asInt());
    assertTrue(result.at("/otherCompletedStatus/p50Ms").isMissingNode());
    assertFalse(Benchmark.latencyGroups(Json.arr()).path("http2xx3xx").has("p50Ms"));
  }

  @Test
  void measuredMixedResponsesPreserveAggregateAndNoPrivateValues() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    var calls = new AtomicInteger();
    server.createContext("/mixed", x -> {
      int n = calls.incrementAndGet();
      try {
        if (n % 2 == 1) Thread.sleep(100);
      } catch (Exception ignored) {}
      byte[] b = "PRIVATE_MARKER".getBytes();
      x.sendResponseHeaders(n % 2 == 1 ? 200 : 503, b.length);
      x.getResponseBody().write(b);
      x.close();
    });
    server.start();
    try (var engine = new Engine(new Store(temp))) {
      var request = new RuntimeTest()
        .req("/mixed")
        .put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/mixed");
      var args = Json.obj().put("count", 4).put("approved", true);
      args.set("request", request);
      args.set("environment", Json.empty().path("environments").get(0));
      var result = BenchmarkTest.runReviewed(engine, args);
      assertEquals(4, calls.get());
      assertEquals(4, result.path("completedTransports").asInt());
      assertEquals(2, result.at("/latencyByStatus/http2xx3xx/count").asInt());
      assertEquals(2, result.at("/latencyByStatus/http4xx5xx/count").asInt());
      assertTrue(
        result.path("p95Ms").asLong() >= result.at("/latencyByStatus/http4xx5xx/p95Ms").asLong()
      );
      assertFalse(result.toString().contains("PRIVATE_MARKER"));
    } finally {
      server.stop(0);
    }
  }
}
