package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class McpTest {

  @TempDir
  Path temp;

  @Test
  void exactSingleUseReviewNoUnapprovedTrafficAndKeyChange() throws Exception {
    try (Engine e = new Engine(new Store(temp))) {
      AtomicInteger calls = new AtomicInteger();
      HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      s.createContext("/mcp", x -> {
        try {
          calls.incrementAndGet();
          var request = Json.parse(new String(x.getRequestBody().readAllBytes()));
          assertEquals("tools/call", request.path("method").asText());
          assertEquals("fixture", request.at("/params/name").asText());
          byte[] b = Json.obj()
            .put("jsonrpc", "2.0")
            .set("id", request.path("id"))
            .toString()
            .getBytes();
          var reply = Json.obj().put("jsonrpc", "2.0");
          reply.set("id", request.path("id"));
          reply.set("result", Json.obj().put("text", "fixture"));
          b = reply.toString().getBytes();
          x.getResponseHeaders().add("Content-Type", "application/json");
          x.sendResponseHeaders(200, b.length);
          x.getResponseBody().write(b);
        } catch (Exception ex) {
          throw new RuntimeException(ex);
        } finally {
          x.close();
        }
      });
      s.start();
      try {
        var args = Json.obj()
          .put("endpoint", "http://127.0.0.1:" + s.getAddress().getPort() + "/mcp")
          .put("method", "tools/call");
        args.set("params", Json.obj().put("name", "fixture").set("arguments", Json.obj()));
        var review = e.mcp.prepare(args);
        String declined = review.path("id").asText();
        assertEquals(0, calls.get());
        assertThrows(Exception.class, () ->
          e.mcp.send(Json.obj().put("id", declined).put("approved", false))
        );
        assertEquals(0, calls.get());
        review = e.mcp.prepare(args);
        String first = review.path("id").asText();
        e.secrets.put("mcp:provider", "changed");
        assertThrows(Exception.class, () ->
          e.mcp.send(Json.obj().put("id", first).put("approved", true))
        );
        assertEquals(0, calls.get());
        var approved = e.mcp.prepare(args);
        var send = Json.obj().put("id", approved.path("id").asText()).put("approved", true);
        assertTrue(e.mcp.send(send).has("result"));
        assertEquals(1, calls.get());
        assertThrows(Exception.class, () -> e.mcp.send(send));
        assertEquals(1, calls.get());
      } finally {
        s.stop(0);
      }
    }
  }

  @Test
  void resourceParamsStrictAndOpaque() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      var a = Json.obj()
        .put("endpoint", "http://localhost:4000/mcp")
        .put("method", "resources/read");
      a.set("params", Json.obj().put("uri", "file:///private/fixture.txt"));
      var review = e.mcp.prepare(a);
      assertEquals("file:///private/fixture.txt", review.at("/payload/params/uri").asText());
      assertTrue(Json.text(review, "credential").contains("never opened locally"));
      for (String uri : new String[] { "relative/path", "", "file:///x\n" }) {
        a.set("params", Json.obj().put("uri", uri));
        assertThrows(Exception.class, () -> e.mcp.prepare(a));
      }
      a.put("method", "resources/list");
      a.set("params", Json.obj().put("cursor", "opaque-next"));
      assertEquals("opaque-next", e.mcp.prepare(a).at("/payload/params/cursor").asText());
      a.set("params", Json.obj().put("cursor", 123));
      assertThrows(Exception.class, () -> e.mcp.prepare(a));
      a.put("method", "resources/templates/list");
      a.set("params", Json.obj());
      assertEquals("resources/templates/list", e.mcp.prepare(a).at("/payload/method").asText());
      a.set("params", Json.obj().put("url", "http://example.com"));
      assertThrows(Exception.class, () -> e.mcp.prepare(a));
    }
  }

  @Test
  void promptsStrictTextOnlyAndOpaque() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      var a = Json.obj().put("endpoint", "http://localhost:4000/mcp").put("method", "prompts/list");
      a.set("params", Json.obj().put("cursor", "next"));
      assertEquals("next", e.mcp.prepare(a).at("/payload/params/cursor").asText());
      a.put("method", "prompts/get");
      a.set(
        "params",
        Json.obj()
          .put("name", "review")
          .set("arguments", Json.obj().put("code", "private fixture <script>literal</script>"))
      );
      assertEquals(
        "private fixture <script>literal</script>",
        e.mcp.prepare(a).at("/payload/params/arguments/code").asText()
      );
      assertTrue(Json.text(e.mcp.prepare(a), "credential").contains("never authority"));
      for (var bad : new com.fasterxml.jackson.databind.JsonNode[] {
        Json.obj().put("name", ""),
        Json.obj().put("name", "x").set("arguments", Json.obj().put("n", 1)),
        Json.obj().put("name", "x").put("extra", true),
        Json.obj()
          .put("name", "x")
          .set("arguments", Json.obj().put("x", "a".repeat(16385))),
      }) {
        a.set("params", bad);
        assertThrows(Exception.class, () -> e.mcp.prepare(a));
      }
      a.set("params", Json.obj().put("name", "review"));
      assertFalse(e.mcp.prepare(a).at("/payload/params").has("arguments"));
    }
  }
}
