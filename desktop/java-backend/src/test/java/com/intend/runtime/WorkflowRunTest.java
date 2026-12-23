package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class WorkflowRunTest {

  @TempDir
  Path temp;

  HttpServer server;
  Engine e;
  String base;
  AtomicInteger first = new AtomicInteger(),
    next = new AtomicInteger();
  volatile String path = "";

  @BeforeEach
  void setup() throws Exception {
    e = new Engine(new Store(temp));
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(
      Executors.newCachedThreadPool(r -> {
        var t = new Thread(r);
        t.setDaemon(true);
        return t;
      })
    );
    server.createContext("/first", x -> {
      first.incrementAndGet();
      reply(x, 200, "{\"id\":\"alpha\"}");
    });
    server.createContext("/next", x -> {
      next.incrementAndGet();
      path = x.getRequestURI().toString();
      reply(x, 200, "{}");
    });
    server.createContext("/retry", x -> reply(x, first.incrementAndGet() == 1 ? 503 : 200, "{}"));
    server.createContext("/slow", x -> {
      first.incrementAndGet();
      try {
        Thread.sleep(3000);
      } catch (Exception ignored) {}
      reply(x, 200, "{}");
    });
    server.start();
    base = "http://127.0.0.1:" + server.getAddress().getPort();
  }

  void reply(HttpExchange x, int status, String text) {
    try {
      byte[] b = text.getBytes();
      x.sendResponseHeaders(status, b.length);
      x.getResponseBody().write(b);
      x.close();
    } catch (Exception ignored) {}
  }

  @AfterEach
  void close() {
    e.close();
    server.stop(0);
  }

  ObjectNode workspace(String one, String two) {
    var w = GitWorkspaceTest.workspace();
    var r = (ObjectNode) w.path("requests").get(0);
    r.put("url", base + one).put("body", "");
    r.set("auth", Json.obj().put("kind", "none").put("username", "").put("secret", ""));
    var second = r
      .deepCopy()
      .put("id", "r2")
      .put("url", base + two);
    ((ArrayNode) w.path("requests")).add(second);
    return w;
  }

  ObjectNode plan() {
    var p = WorkflowScenarioTest.scenario();
    ((ObjectNode) p.path("nodes").get(1)).put("requestId", "r2").put("onFailure", "");
    return p;
  }

  JsonNode await() throws Exception {
    for (int n = 0; n < 500 && e.workflow.busy.get(); n++) Thread.sleep(10);
    assertFalse(e.workflow.busy.get());
    return e.workflow.snapshot();
  }

  @Test
  void branchesCaptureValueRoutingAndIsolation() throws Exception {
    var w = workspace("/first", "/next");
    var r = (ObjectNode) w.path("requests").get(0);
    ((ArrayNode) r.path("captures")).add(Json.pair("ITEM", "/id"));
    ((ArrayNode) w.at("/requests/1/params")).add(Json.pair("captured", "{{ITEM}}"));
    e.secrets.put("capture:ITEM", "OLD_GLOBAL");
    var p = plan();
    var review = e.workflow.prepare(p, w);
    assertEquals(0, first.get());
    assertTrue(review.toString().contains("/next"));
    e.workflow.start(Json.text(review, "ticket"), p, w);
    var result = await();
    assertEquals("complete", Json.text(result, "state"));
    assertEquals(1, first.get());
    assertEquals(1, next.get());
    assertTrue(path.contains("captured=alpha"));
    assertEquals("OLD_GLOBAL", e.secrets.get("capture:ITEM"));
    assertFalse(result.toString().contains("alpha"));
    assertThrows(Exception.class, () -> e.workflow.start(Json.text(review, "ticket"), p, w));
  }

  @Test
  void explicitRetryRepeatCycleCapAndConditionFalse() throws Exception {
    var w = workspace("/retry", "/next");
    var p = plan();
    ((ObjectNode) p.path("nodes").get(0)).put("retries", 1).put("repeat", 2);
    var review = e.workflow.prepare(p, w);
    e.workflow.start(Json.text(review, "ticket"), p, w);
    assertEquals("complete", Json.text(await(), "state"));
    assertEquals(3, first.get());
    assertEquals(1, next.get());
    p = plan();
    ((ObjectNode) p.path("nodes").get(1)).put("onSuccess", "first");
    p.put("maxSteps", 3);
    review = e.workflow.prepare(p, w);
    e.workflow.start(Json.text(review, "ticket"), p, w);
    assertEquals("error", Json.text(await(), "state"));
    assertEquals(3, e.workflow.snapshot().path("attempts").asInt());
  }

  @Test
  void privateReviewStaleSecretsDestinationMutationRefusalAndCancel() throws Exception {
    var w = workspace("/slow", "/next");
    var p = plan();
    ((ObjectNode) w.path("requests").get(0)).put("body", "PRIVATE_BODY");
    var review = e.workflow.prepare(p, w);
    assertTrue(review.toString().contains("PRIVATE_BODY"));
    e.secrets.put("changed", "secret");
    String stale = Json.text(review, "ticket");
    assertThrows(Exception.class, () -> e.workflow.start(stale, p, w));
    assertEquals(0, first.get());
    review = e.workflow.prepare(p, w);
    e.workflow.start(Json.text(review, "ticket"), p, w);
    while (first.get() == 0) Thread.sleep(10);
    e.workflow.cancel();
    assertEquals("cancelled", Json.text(await(), "state"));
    assertEquals(0, next.get());
    ((ObjectNode) w.path("requests").get(0)).put("url", "{{HOST}}/next");
    assertThrows(Exception.class, () -> e.workflow.prepare(p, w));
  }

  @Test
  void falseConditionFailureEdgesAndFolderSnapshotBinding() throws Exception {
    var w = workspace("/first", "/next");
    var p = plan();
    ((ObjectNode) p.path("nodes").get(0))
      .put("onSuccess", "")
      .put("onFailure", "next")
      .set("condition", Json.obj().put("kind", "previous-passed"));
    var review = e.workflow.prepare(p, w);
    e.workflow.start(Json.text(review, "ticket"), p, w);
    var result = await();
    assertEquals("complete", Json.text(result, "state"));
    assertEquals(0, first.get());
    assertEquals(1, next.get());
    assertEquals("condition-false", Json.text(result.path("rows").get(0), "outcome"));
    p = plan();
    review = e.workflow.prepare(p, w);
    String ticket = Json.text(review, "ticket");
    FolderVariables.save(
      e.store,
      Json.text(w.path("requests").get(0), "collection"),
      Json.arr().add(Json.obj().put("key", "ordinary").put("value", "changed")),
      false
    );
    var finalPlan = p;
    assertThrows(Exception.class, () -> e.workflow.start(ticket, finalPlan, w));
    assertEquals(0, first.get());
  }

  @Test
  void realFailureBranchesAndImmutableFolderValuesAfterStart() throws Exception {
    var w = workspace("/retry", "/next");
    var p = plan();
    ((ObjectNode) p.path("nodes").get(0)).put("onSuccess", "").put("onFailure", "next");
    ((ObjectNode) p.path("nodes").get(1)).set(
      "condition",
      Json.obj().put("kind", "previous-failed")
    );
    var review = e.workflow.prepare(p, w);
    e.workflow.start(Json.text(review, "ticket"), p, w);
    var result = await();
    assertEquals("complete", Json.text(result, "state"));
    assertEquals(503, result.path("rows").get(0).path("status").asInt());
    assertEquals(1, next.get());
    var q = workspace("/slow", "/next");
    ((ArrayNode) q.at("/requests/1/params")).add(Json.pair("folder", "{{ordinary}}"));
    String folder = Json.text(q.path("requests").get(0), "collection");
    FolderVariables.save(
      e.store,
      folder,
      Json.arr().add(Json.obj().put("key", "ordinary").put("value", "reviewed")),
      false
    );
    var plan = plan();
    var r = e.workflow.prepare(plan, q);
    e.workflow.start(Json.text(r, "ticket"), plan, q);
    while (first.get() < 2) Thread.sleep(10);
    FolderVariables.save(
      e.store,
      folder,
      Json.arr().add(Json.obj().put("key", "ordinary").put("value", "AFTER_REVIEW")),
      false
    );
    assertEquals("complete", Json.text(await(), "state"));
    assertTrue(path.contains("folder=reviewed"));
    assertFalse(path.contains("AFTER_REVIEW"));
  }

  @Test
  void hostileCaptureRemainsEncodedQueryDataNotDestination() throws Exception {
    server.createContext("/hostile", x ->
      reply(x, 200, "{\"id\":\"https://elsewhere.invalid/escape?x=1#fragment&injected=yes\"}")
    );
    var w = workspace("/hostile", "/next");
    ((ArrayNode) w.at("/requests/0/captures")).add(Json.pair("ITEM", "/id"));
    ((ArrayNode) w.at("/requests/1/params")).add(Json.pair("route", "{{ITEM}}"));
    ((ArrayNode) w.at("/requests/1/headers")).add(Json.pair("X-Captured", "{{ITEM}}"));
    ((ObjectNode) w.at("/requests/1")).put("body", "{{ITEM}}");
    var p = plan();
    var r = e.workflow.prepare(p, w);
    e.workflow.start(Json.text(r, "ticket"), p, w);
    assertEquals("complete", Json.text(await(), "state"));
    assertEquals(1, next.get());
    assertTrue(
      path.startsWith(
        "/next?route=https%3A%2F%2Felsewhere.invalid%2Fescape%3Fx%3D1%23fragment%26injected%3Dyes"
      )
    );
    assertFalse(path.contains("&injected"));
  }

  @Test
  void terminalAssertionFailureAndFalseConditionAreNotSuccessful() throws Exception {
    var w = workspace("/first", "/next");
    ((ArrayNode) w.at("/requests/1/assertions")).add(
      Json.obj().put("target", "status").put("operator", "equals").put("expected", "201")
    );
    var p = plan();
    var review = e.workflow.prepare(p, w);
    e.workflow.start(Json.text(review, "ticket"), p, w);
    var result = await();
    assertEquals("failed", Json.text(result, "state"));
    assertEquals(2, result.path("attempts").asInt());
    assertEquals("failed", Json.text(result.path("rows").get(1), "outcome"));
    assertEquals(1, first.get());
    p = plan();
    ((ObjectNode) p.path("nodes").get(1)).set(
      "condition",
      Json.obj().put("kind", "previous-status").put("status", 201)
    );
    review = e.workflow.prepare(p, w);
    e.workflow.start(Json.text(review, "ticket"), p, w);
    result = await();
    assertEquals("failed", Json.text(result, "state"));
    assertEquals(1, result.path("attempts").asInt());
    assertEquals("condition-false", Json.text(result.path("rows").get(1), "outcome"));
  }
}
