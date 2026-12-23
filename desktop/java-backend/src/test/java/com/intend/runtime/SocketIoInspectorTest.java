package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class SocketIoInspectorTest {

  @TempDir
  Path temp;

  static void send(OutputStream out, String text) throws Exception {
    byte[] b = text.getBytes(java.nio.charset.StandardCharsets.UTF_8);
    out.write(0x81);
    out.write(b.length);
    out.write(b);
    out.flush();
  }

  static String read(InputStream input) throws Exception {
    var in = new DataInputStream(input);
    assertEquals(0x81, in.readUnsignedByte());
    int second = in.readUnsignedByte();
    int n = second & 127;
    if (n == 126) n = in.readUnsignedShort();
    assertTrue((second & 128) != 0);
    byte[] key = in.readNBytes(4),
      b = in.readNBytes(n);
    for (int i = 0; i < n; i++) b[i] ^= key[i % 4];
    return new String(b, java.nio.charset.StandardCharsets.UTF_8);
  }

  @Test
  void realWebSocketEngineNamespaceEventAndReplay() throws Exception {
    try (
      var server = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
      var engine = new Engine(new Store(temp))
    ) {
      var received = new CompletableFuture<String>();
      Thread t = new Thread(() -> {
        try (var socket = server.accept()) {
          socket.setSoTimeout(5000);
          var in = socket.getInputStream();
          var line = new StringBuilder();
          String key = "";
          while (true) {
            int c = in.read();
            if (c < 0) throw new EOFException();
            line.append((char) c);
            if (line.toString().endsWith("\r\n\r\n")) break;
          }
          for (String header : line.toString().split("\r\n"))
            if (header.toLowerCase().startsWith("sec-websocket-key:")) key = header
              .substring(header.indexOf(':') + 1)
              .trim();
          String accept = Base64.getEncoder().encodeToString(
            java.security.MessageDigest.getInstance("SHA-1").digest(
              (key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes()
            )
          );
          var out = socket.getOutputStream();
          out.write(
            (
              "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
              accept +
              "\r\n\r\n"
            ).getBytes()
          );
          send(
            out,
            "0{\"sid\":\"engine\",\"upgrades\":[],\"pingInterval\":25000,\"pingTimeout\":20000}"
          );
          assertEquals("40", read(in));
          send(out, "40{\"sid\":\"namespace\"}");
          received.complete(read(in));
          assertEquals("41", read(in));
        } catch (Exception e) {
          received.completeExceptionally(e);
        }
      });
      t.setDaemon(true);
      t.start();
      var args = Json.obj()
        .put("endpoint", "ws://127.0.0.1:" + server.getLocalPort() + "/socket.io/")
        .put("event", "fixture");
      args.set("arguments", Json.arr().add("private-雪"));
      var review = engine.socketio.prepare(args);
      var send = Json.obj().put("id", Json.text(review, "id")).put("approved", true);
      assertEquals(
        "event-written-not-acknowledged",
        engine.socketio.send(send).path("state").asText()
      );
      assertEquals("42[\"fixture\",\"private-雪\"]", received.get(5, TimeUnit.SECONDS));
      assertThrows(Exception.class, () -> engine.socketio.send(send));
    }
  }

  @Test
  void remotePlainAndReservedRefuse() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      assertThrows(Exception.class, () ->
        SocketIoInspector.endpoint("ws://example.com/socket.io/")
      );
      var a = Json.obj().put("endpoint", "ws://localhost:3000/socket.io/").put("event", "connect");
      a.set("arguments", Json.arr());
      assertThrows(Exception.class, () -> e.socketio.prepare(a));
    }
  }

  @Test
  void matchingAcknowledgementAndWrongIdNoRetry() throws Exception {
    for (String namespace : new String[] { "/", "/admin" })
      for (boolean valid : new boolean[] { true, false })
        try (
          var server = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
          var engine = new Engine(new Store(temp))
        ) {
          var got = new CompletableFuture<String>();
          Thread thread = new Thread(() -> {
            try (var socket = server.accept()) {
              socket.setSoTimeout(5000);
              var in = socket.getInputStream();
              StringBuilder headers = new StringBuilder();
              for (int c; (c = in.read()) != -1; ) {
                headers.append((char) c);
                if (headers.toString().endsWith("\r\n\r\n")) break;
              }
              String key = "";
              for (String h : headers.toString().split("\r\n"))
                if (h.toLowerCase().startsWith("sec-websocket-key:")) key = h
                  .substring(h.indexOf(':') + 1)
                  .trim();
              String accept = Base64.getEncoder().encodeToString(
                java.security.MessageDigest.getInstance("SHA-1").digest(
                  (key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes()
                )
              );
              var out = socket.getOutputStream();
              out.write(
                (
                  "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
                  accept +
                  "\r\n\r\n"
                ).getBytes()
              );
              send(out, "0{\"sid\":\"engine\",\"pingInterval\":25000,\"pingTimeout\":20000}");
              String prefix = namespace.equals("/") ? "" : namespace + ",";
              assertEquals("40" + prefix, read(in));
              send(out, "40" + prefix + "{\"sid\":\"namespace\"}");
              got.complete(read(in));
              send(out, valid ? "43" + prefix + "1[\"ack-private\"]" : "43" + prefix + "2[]");
              if (valid) assertEquals("41" + prefix, read(in));
            } catch (Exception e) {
              got.completeExceptionally(e);
            }
          });
          thread.setDaemon(true);
          thread.start();
          var a = Json.obj()
            .put("endpoint", "ws://127.0.0.1:" + server.getLocalPort() + "/socket.io/")
            .put("event", "fixture")
            .put("acknowledgement", true)
            .put("namespace", namespace);
          a.set("arguments", Json.arr());
          var review = engine.socketio.prepare(a);
          var args = Json.obj().put("id", Json.text(review, "id")).put("approved", true);
          if (valid) {
            var result = engine.socketio.send(args);
            assertEquals("acknowledgement-received", Json.text(result, "state"));
            assertEquals("ack-private", result.at("/arguments/0").asText());
          } else assertTrue(
            assertThrows(Exception.class, () -> engine.socketio.send(args))
              .getMessage()
              .contains("acceptance unknown")
          );
          assertEquals(
            "42" + (namespace.equals("/") ? "" : namespace + ",") + "1[\"fixture\"]",
            got.get(5, TimeUnit.SECONDS)
          );
          assertThrows(Exception.class, () -> engine.socketio.send(args));
        }
  }

  @Test
  void namespacePacketAndValidation() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      var a = Json.obj()
        .put("endpoint", "ws://localhost:3000/socket.io/")
        .put("event", "fixture")
        .put("namespace", "/admin")
        .put("acknowledgement", true);
      a.set("arguments", Json.arr().add("private"));
      var r = e.socketio.prepare(a);
      assertEquals("42/admin,1[\"fixture\",\"private\"]", r.path("packet").asText());
      for (String bad : new String[] {
        "admin",
        "/admin,evil",
        "/admin?x=1",
        "//admin",
        "/admin/",
        "/a b",
      }) {
        a.put("namespace", bad);
        assertThrows(Exception.class, () -> e.socketio.prepare(a));
      }
      assertThrows(Exception.class, () ->
        e.socketio.send(Json.obj().put("id", Json.text(r, "id")).put("approved", true))
      );
    }
  }
}
