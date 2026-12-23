package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class TransportSafetyTest {

  @TempDir
  Path temp;

  @Test
  void rejectedCaptureIsVisibleAndOtherCapturesStillStore() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      var request = Json.obj();
      var captures = Json.arr();
      captures.add(Json.pair("TOO_BIG", "/large"));
      captures.add(Json.pair("MISSING", "/missing"));
      captures.add(Json.pair("VALID", "/ok"));
      request.set("captures", captures);
      var run = engine.new Run(request);
      engine.capture(
        run,
        request,
        Json.obj().put("large", "x".repeat(65537)).put("ok", "small").toString()
      );
      assertEquals(2, run.snapshot().path("warnings").size());
      assertFalse(engine.secrets.containsKey("capture:TOO_BIG"));
      assertEquals("small", engine.secrets.get("capture:VALID"));
      assertFalse(run.snapshot().toString().contains("x".repeat(100)));
    }
  }

  @Test
  void completedResponseBudgetEvictsOldestButKeepsActive() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      for (int i = 0; i < 12; i++) {
        var run = engine.new Run(Json.obj().put("id", String.valueOf(i)));
        run.value.put("state", "complete").put("bytes", 1024 * 1024);
        engine.runs.put(run.id, run);
      }
      var active = engine.new Run(Json.obj().put("id", "active"));
      engine.runs.put(active.id, active);
      engine.prune();
      assertEquals(9, engine.runs.size());
      assertTrue(engine.runs.containsKey(active.id));
    }
  }

  @Test
  void serializedFrameCapHandlesEscapingAndKeepsRequestId() throws Exception {
    var response = Json.obj()
      .put("id", 42)
      .put("ok", true)
      .put("value", "\u0001".repeat(6 * 1024 * 1024));
    byte[] bytes = Main.responseBytes(response);
    assertTrue(bytes.length < 1024);
    var result = Json.M.readTree(bytes);
    assertFalse(result.path("ok").asBoolean());
    assertEquals(42, result.path("id").asInt());
    assertTrue(result.path("error").asText().contains("30 MB"));
  }

  @Test
  void modelCatalogRequiresRemoteDisclosureConsentBeforeNetwork() throws Exception {
    try (Engine engine = new Engine(new Store(temp))) {
      engine.secrets.put("ai:provider", "PRIVATE");
      Exception error = assertThrows(Exception.class, () ->
        engine.assistant.models("custom", "https://example.invalid/v1", false)
      );
      assertTrue(error.getMessage().contains("disclosure consent"));
    }
  }

  @Test
  void activeStreamOutlivesIdlePeriodAndIdleEventuallyCloses() throws Exception {
    var scheduler = Executors.newSingleThreadScheduledExecutor();
    CountDownLatch closed = new CountDownLatch(1);
    try (IdleWatch watch = new IdleWatch(scheduler, 120, closed::countDown)) {
      for (int i = 0; i < 8; i++) {
        Thread.sleep(40);
        watch.progress();
      }
      assertFalse(watch.timedOut.get());
      assertEquals(1, closed.getCount());
      assertTrue(closed.await(500, TimeUnit.MILLISECONDS));
      assertTrue(watch.timedOut.get());
    } finally {
      scheduler.shutdownNow();
    }
  }
}
