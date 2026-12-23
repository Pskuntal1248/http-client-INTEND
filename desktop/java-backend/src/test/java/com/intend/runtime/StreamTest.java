package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class StreamTest {

  @TempDir
  Path temp;

  Engine engine;

  @BeforeEach
  void setup() {
    engine = new Engine(new Store(temp));
  }

  @AfterEach
  void clean() {
    engine.close();
  }

  ObjectNode req(String protocol, String url) {
    ObjectNode r = Json.obj()
      .put("id", "one")
      .put("name", "Stream")
      .put("collection", "Fixture")
      .put("method", "GET")
      .put("protocol", protocol)
      .put("url", url)
      .put("body", "")
      .put("variables", "{}");
    for (String k : new String[] { "headers", "params", "assertions", "captures" })
      r.set(k, Json.arr());
    r.set("auth", Json.obj().put("kind", "none"));
    return r;
  }

  JsonNode waitRun(String id) throws Exception {
    for (int i = 0; i < 200; i++) {
      JsonNode r = engine.run(id).snapshot();
      if (!Set.of("connecting", "running").contains(Json.text(r, "state"))) return r;
      Thread.sleep(20);
    }
    throw new AssertionError("Stream not settled");
  }

  @Test
  void sseLinesAndMimeGuard() throws Exception {
    HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    s.createContext("/events", e -> {
      byte[] bytes = "event: tick\ndata: {\"text\":\"नमस्ते\"}\n\n".getBytes(StandardCharsets.UTF_8);
      e.getResponseHeaders().set("Content-Type", "text/event-stream");
      e.sendResponseHeaders(200, bytes.length);
      e.getResponseBody().write(bytes);
      e.close();
    });
    s.createContext("/wrong", e -> {
      e.sendResponseHeaders(200, -1);
      e.close();
    });
    s.start();
    try {
      String base = "http://127.0.0.1:" + s.getAddress().getPort();
      JsonNode result = waitRun(
        engine.start(req("sse", base + "/events"), Json.empty().path("environments").get(0))
      );
      assertEquals("complete", Json.text(result, "state"));
      assertTrue(result.path("events").toString().contains("नमस्ते"));
      result = waitRun(
        engine.start(req("sse", base + "/wrong"), Json.empty().path("environments").get(0))
      );
      assertEquals("error", Json.text(result, "state"));
    } finally {
      s.stop(0);
    }
  }

  @Test
  void websocketConnectReceiveSendClose() throws Exception {
    try (ServerSocket server = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
      ExecutorService peer = Executors.newSingleThreadExecutor();
      try {
        Future<String> incoming = peer.submit(() -> {
          try (Socket socket = server.accept()) {
            socket.setSoTimeout(5000);
            InputStream in = socket.getInputStream();
            ByteArrayOutputStream raw = new ByteArrayOutputStream();
            int c;
            while ((c = in.read()) != -1) {
              raw.write(c);
              if (raw.toString(StandardCharsets.ISO_8859_1).endsWith("\r\n\r\n")) break;
            }
            String request = raw.toString(StandardCharsets.ISO_8859_1),
              key = Arrays.stream(request.split("\r\n"))
                .filter(l -> l.toLowerCase().startsWith("sec-websocket-key:"))
                .findFirst()
                .orElseThrow()
                .split(":", 2)[1]
                .trim();
            String accept = Base64.getEncoder().encodeToString(
              MessageDigest.getInstance("SHA-1").digest(
                (key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.ISO_8859_1)
              )
            );
            OutputStream out = socket.getOutputStream();
            out.write(
              (
                "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
                accept +
                "\r\n\r\n"
              ).getBytes(StandardCharsets.ISO_8859_1)
            );
            out.write(new byte[] { (byte) 0x81, 5, 'h', 'e', 'l', 'l', 'o' });
            out.flush();
            int opcode = in.read(),
              length = in.read() & 127;
            byte[] mask = in.readNBytes(4),
              payload = in.readNBytes(length);
            for (int i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
            out.write(new byte[] { (byte) 0x88, 2, 3, (byte) 0xe8 });
            out.flush();
            return new String(payload, StandardCharsets.UTF_8);
          }
        });
        String id = engine.start(
          req("websocket", "ws://127.0.0.1:" + server.getLocalPort() + "/"),
          Json.empty().path("environments").get(0)
        );
        for (int i = 0; i < 100 && engine.run(id).socket == null; i++) Thread.sleep(20);
        engine.send(id, "client");
        JsonNode result = waitRun(id);
        assertEquals("client", incoming.get(5, TimeUnit.SECONDS));
        assertEquals("complete", Json.text(result, "state"));
        assertTrue(result.path("events").toString().contains("hello"));
        assertTrue(result.path("events").toString().contains("> client"));
      } finally {
        peer.shutdownNow();
      }
    }
  }

  @Test
  void fragmentedTextUsesUtf8BudgetBeforeCompletion() {
    BoundedText text = new BoundedText();
    text.append("€".repeat(Json.LIMIT / 3));
    assertThrows(IllegalArgumentException.class, () -> text.append("€"));
    text.clear();
    for (int i = 0; i < 100; i++) {
      text.append("\uD83D");
      text.append("\uDE00");
    }
    assertEquals("😀".repeat(100), text.toString());
    text.clear();
    text.append("a".repeat(Json.LIMIT));
    assertThrows(IllegalArgumentException.class, () -> text.append("x"));
  }
}
