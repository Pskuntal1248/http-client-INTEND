package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class McpSessionTest {

  @TempDir
  Path temp;

  ObjectNode args(String endpoint, String method) {
    ObjectNode a = Json.obj()
      .put("endpoint", endpoint)
      .put("method", method)
      .put("transport", "session-json");
    a.set(
      "params",
      method.equals("initialize")
        ? Json.obj().put("protocolVersion", "2025-03-26").set("capabilities", Json.obj())
        : Json.obj()
    );
    if (method.equals("initialize")) ((ObjectNode) a.path("params")).set(
      "clientInfo",
      Json.obj().put("name", "fixture").put("version", "1")
    );
    return a;
  }

  com.fasterxml.jackson.databind.JsonNode send(Engine e, ObjectNode a) throws Exception {
    var r = e.mcp.prepare(a);
    return e.mcp.send(Json.obj().put("id", r.path("id").asText()).put("approved", true));
  }

  @Test
  void explicitLifecycleBoundSessionHeader404DeleteAndNoAutoTraffic() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    AtomicBoolean expire = new AtomicBoolean();
    HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    s.createContext("/mcp", x -> {
      try {
        calls.incrementAndGet();
        if (x.getRequestMethod().equals("DELETE")) {
          assertEquals("fixture-session", x.getRequestHeaders().getFirst("Mcp-Session-Id"));
          x.sendResponseHeaders(405, -1);
          return;
        }
        var req = Json.parse(new String(x.getRequestBody().readAllBytes()));
        assertEquals(
          "application/json, text/event-stream",
          x.getRequestHeaders().getFirst("Accept")
        );
        String method = Json.text(req, "method");
        if (method.equals("initialize")) assertNull(
          x.getRequestHeaders().getFirst("Mcp-Session-Id")
        );
        else {
          assertEquals("fixture-session", x.getRequestHeaders().getFirst("Mcp-Session-Id"));
          if (expire.get()) {
            x.sendResponseHeaders(404, -1);
            return;
          }
        }
        if (method.equals("notifications/initialized")) {
          assertFalse(req.has("id"));
          x.sendResponseHeaders(202, -1);
          return;
        }
        ObjectNode result = Json.obj();
        if (method.equals("initialize")) {
          result.put("protocolVersion", "2025-03-26");
          result.set("capabilities", Json.obj().set("tools", Json.obj()));
          result.set("serverInfo", Json.obj().put("name", "fixture").put("version", "1"));
          x.getResponseHeaders().add("Mcp-Session-Id", "fixture-session");
        } else result.set("tools", Json.arr());
        var reply = Json.obj().put("jsonrpc", "2.0");
        reply.set("id", req.path("id"));
        reply.set("result", result);
        byte[] data = reply.toString().getBytes();
        x.getResponseHeaders().add("Content-Type", "application/json");
        x.sendResponseHeaders(200, data.length);
        x.getResponseBody().write(data);
      } catch (Exception ex) {
        throw new RuntimeException(ex);
      } finally {
        x.close();
      }
    });
    s.start();
    String url = "http://127.0.0.1:" + s.getAddress().getPort() + "/mcp";
    try (var e = new Engine(new Store(temp))) {
      assertThrows(Exception.class, () -> e.mcp.prepare(args(url, "tools/list")));
      assertEquals(0, calls.get());
      var review = e.mcp.prepare(args(url, "initialize"));
      assertEquals(0, calls.get());
      assertThrows(Exception.class, () ->
        e.mcp.send(Json.obj().put("id", Json.text(review, "id")).put("approved", false))
      );
      assertEquals(0, calls.get());
      send(e, args(url, "initialize"));
      assertEquals(1, calls.get());
      assertThrows(Exception.class, () -> e.mcp.prepare(args(url, "tools/list")));
      assertThrows(Exception.class, () -> e.mcp.prepare(args(url, "initialize")));
      send(e, args(url, "notifications/initialized"));
      assertEquals(2, calls.get());
      assertThrows(Exception.class, () -> e.mcp.prepare(args(url, "resources/list")));
      assertThrows(Exception.class, () -> e.mcp.prepare(args(url + "2", "tools/list")));
      e.secrets.put("mcp:provider", "changed");
      assertThrows(Exception.class, () -> e.mcp.prepare(args(url, "tools/list")));
      e.secrets.clear();
      send(e, args(url, "tools/list"));
      assertEquals(3, calls.get());
      expire.set(true);
      assertThrows(Exception.class, () -> send(e, args(url, "tools/list")));
      assertEquals(4, calls.get());
      assertEquals("none", e.mcp.phase);
      assertThrows(Exception.class, () -> e.mcp.prepare(args(url, "tools/list")));
      expire.set(false);
      send(e, args(url, "initialize"));
      send(e, args(url, "notifications/initialized"));
      assertEquals(
        "not-supported;serverexpiryunknown",
        send(e, args(url, "session/delete")).path("remoteTermination").asText()
      );
      assertEquals("none", e.mcp.phase);
      assertEquals(7, calls.get());
    } finally {
      s.stop(0);
    }
  }

  @Test
  void clearForgetsSessionAndRejectsClientCapabilities() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      var a = args("http://localhost:4000/mcp", "initialize");
      ((ObjectNode) a.path("params")).set("capabilities", Json.obj().set("sampling", Json.obj()));
      assertThrows(Exception.class, () -> e.mcp.prepare(a));
      e.mcp.sessionId = "private-session";
      e.mcp.phase = "ready";
      long gen = e.mcp.generation;
      e.clear();
      assertEquals("none", e.mcp.phase);
      assertTrue(e.mcp.sessionId.isEmpty());
      assertTrue(e.mcp.generation > gen);
    }
  }
}
