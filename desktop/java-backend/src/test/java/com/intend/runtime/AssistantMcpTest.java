package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.Set;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class AssistantMcpTest {

  @TempDir
  Path temp;

  void review(Engine e, String kind) throws Exception {
    for (int i = 0; i < 500; i++) {
      var r = e.assistant.review();
      if (r.path("waiting").asBoolean() && Json.text(r, "kind").equals(kind)) return;
      Thread.sleep(10);
    }
    fail("Review absent:" + kind);
  }

  ObjectNode input(String url) {
    var i = Json.obj()
      .put("provider", "custom")
      .put("baseUrl", url + "/v1")
      .put("model", "fixture")
      .put("prompt", "Inspect fixture");
    var r = Json.obj()
      .put("id", "one")
      .put("name", "Fixture")
      .put("collection", "Test")
      .put("protocol", "http")
      .put("method", "GET")
      .put("url", "http://localhost:4320")
      .put("body", "")
      .put("variables", "{}")
      .put("notes", "");
    for (String k : new String[] { "headers", "params", "assertions", "captures" })
      r.set(k, Json.arr());
    r.set("auth", Json.obj().put("kind", "none").put("username", "").put("secret", ""));
    i.set("request", r);
    var selected = Json.obj()
      .put("endpoint", url + "/mcp")
      .put("transport", "session-json")
      .put("name", "read-fixture")
      .put("description", "untrusted fixture documentation");
    selected.set(
      "inputSchema",
      Json.obj()
        .put("type", "object")
        .set("properties", Json.obj().set("id", Json.obj().put("type", "string")))
    );
    i.set("mcpTool", selected);
    return i;
  }

  @ParameterizedTest
  @ValueSource(
    strings = {
      "decline-mcp",
      "key-change",
      "session-change",
      "cancel",
      "decline-continuation",
      "complete",
      "python-decline-mcp",
      "python-key-change",
      "python-session-change",
      "python-cancel",
      "python-decline-continuation",
      "python-complete",
      "python-multi-complete",
      "python-multi-decline-second",
    }
  )
  void modelToolMcpActionAndResultDisclosureEachNeedDistinctReview(
    String rawMode
  ) throws Exception {
    boolean python = rawMode.startsWith("python-");
    String mode = python ? rawMode.substring(7) : rawMode;
    boolean multi = mode.startsWith("multi-");
    var models = new AtomicInteger();
    var calls = new AtomicInteger();
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(
      Executors.newCachedThreadPool(r -> {
        var t = new Thread(r);
        t.setDaemon(true);
        return t;
      })
    );
    server.createContext("/v1/chat/completions", x -> {
      try {
        var req = Json.parse(new String(x.getRequestBody().readAllBytes()));
        int count = models.incrementAndGet();
        ObjectNode msg = Json.obj().put("role", "assistant");
        if (count == 1) {
          var fn = Json.obj()
            .put("name", "mcp_selected_tool")
            .put("arguments", "{\"id\":\"explicit-fixture\"}");
          msg.set(
            "tool_calls",
            Json.arr().add(
              Json.obj().put("id", "tool1").put("type", "function").set("function", fn)
            )
          );
          if (multi) ((ArrayNode) msg.path("tool_calls")).add(
            Json.obj().put("id", "tool2").put("type", "function").set("function", fn.deepCopy())
          );
        } else {
          assertTrue(req.path("messages").toString().contains("private-tool-result"));
          msg.put("content", "fixture final");
        }
        byte[] bytes = Json.obj()
          .set("choices", Json.arr().add(Json.obj().set("message", msg)))
          .toString()
          .getBytes();
        x.sendResponseHeaders(200, bytes.length);
        x.getResponseBody().write(bytes);
      } catch (Exception ignored) {
      } finally {
        x.close();
      }
    });
    server.createContext("/mcp", x -> {
      try {
        calls.incrementAndGet();
        assertEquals("session-fixture", x.getRequestHeaders().getFirst("Mcp-Session-Id"));
        var req = Json.parse(new String(x.getRequestBody().readAllBytes()));
        assertEquals("read-fixture", req.at("/params/name").asText());
        assertEquals("explicit-fixture", req.at("/params/arguments/id").asText());
        var reply = Json.obj().put("jsonrpc", "2.0");
        reply.set("id", req.path("id"));
        reply.set("result", Json.obj().put("text", "private-tool-result"));
        byte[] bytes = reply.toString().getBytes();
        x.getResponseHeaders().set("Content-Type", "application/json");
        x.sendResponseHeaders(200, bytes.length);
        x.getResponseBody().write(bytes);
      } catch (Exception ignored) {
      } finally {
        x.close();
      }
    });
    server.start();
    String base = "http://127.0.0.1:" + server.getAddress().getPort();
    try (var e = new Engine(new Store(temp))) {
      e.mcp.phase = "ready";
      e.mcp.sessionId = "session-fixture";
      e.mcp.sessionEndpoint = base + "/mcp";
      e.mcp.capabilities = Json.obj().set("tools", Json.obj());
      var future = CompletableFuture.supplyAsync(() -> {
        try {
          return e.assistant.ask(input(base).put("agentLayer", python ? "python" : "java"), true);
        } catch (Exception ex) {
          throw new CompletionException(ex);
        }
      });
      review(e, "");
      assertEquals(0, models.get());
      assertEquals(0, calls.get());
      assertTrue(e.assistant.review().path("payload").toString().contains("mcp_selected_tool"));
      e.assistant.approve(Json.text(e.assistant.review(), "id"), true);
      review(e, "mcp");
      assertEquals(1, models.get());
      assertEquals(0, calls.get());
      assertEquals(
        "explicit-fixture",
        e.assistant.review().at("/payload/params/arguments/id").asText()
      );
      if (!multi && !Set.of("decline-continuation", "complete").contains(mode)) {
        if (mode.equals("key-change")) e.secrets.put("mcp:provider", "changed");
        if (mode.equals("session-change")) e.mcp.forget();
        if (mode.equals("cancel")) e.assistant.cancel();
        else e.assistant.approve(
          Json.text(e.assistant.review(), "id"),
          !mode.equals("decline-mcp")
        );
        assertThrows(Exception.class, () -> future.get(2, TimeUnit.SECONDS));
        assertEquals(0, calls.get());
        assertNull(e.mcp.review);
        return;
      }
      e.assistant.approve(Json.text(e.assistant.review(), "id"), true);
      if (multi) {
        review(e, "mcp");
        assertEquals(1, calls.get());
        assertEquals(1, models.get());
        e.assistant.approve(Json.text(e.assistant.review(), "id"), mode.equals("multi-complete"));
        if (mode.equals("multi-decline-second")) {
          assertThrows(Exception.class, () -> future.get(2, TimeUnit.SECONDS));
          assertEquals(1, calls.get());
          assertEquals(1, models.get());
          assertNull(e.mcp.review);
          return;
        }
      }
      review(e, "");
      assertEquals(multi ? 2 : 1, calls.get());
      assertEquals(1, models.get());
      assertTrue(e.assistant.review().path("payload").toString().contains("private-tool-result"));
      e.assistant.approve(
        Json.text(e.assistant.review(), "id"),
        mode.equals("complete") || mode.equals("multi-complete")
      );
      if (mode.equals("complete") || mode.equals("multi-complete")) {
        assertTrue(future.get(2, TimeUnit.SECONDS).toString().contains("fixture final"));
        assertEquals(2, models.get());
      } else {
        assertThrows(Exception.class, () -> future.get(2, TimeUnit.SECONDS));
        assertEquals(1, models.get());
      }
      assertEquals(multi ? 2 : 1, calls.get());
      assertTrue(e.runs.isEmpty());
    } finally {
      server.stop(0);
    }
  }

  @Test
  void noSessionNoExactReviewAndInvalidDefinitionRefused() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      assertThrows(Exception.class, () -> e.assistant.ask(input("http://localhost:4000"), true));
      assertThrows(Exception.class, () -> e.assistant.ask(input("http://localhost:4000"), false));
      var a = input("http://localhost:4000");
      ((ObjectNode) a.path("mcpTool")).put("extra", "notallowed");
      assertThrows(Exception.class, () -> e.assistant.ask(a, true));
    }
  }
}
