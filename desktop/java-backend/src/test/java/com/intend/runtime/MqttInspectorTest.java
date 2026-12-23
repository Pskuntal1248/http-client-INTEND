package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class MqttInspectorTest {

  @TempDir
  Path temp;

  static byte[] read(DataInputStream in, int expected) throws Exception {
    assertEquals(expected, in.readUnsignedByte());
    int n = 0,
      m = 1,
      d;
    do {
      d = in.readUnsignedByte();
      n += (d & 127) * m;
      m *= 128;
    } while ((d & 128) != 0);
    return in.readNBytes(n);
  }

  @Test
  void actualBrokerSingleQoS0PacketAndReviewReplayRefusal() throws Exception {
    try (
      var broker = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
      var engine = new Engine(new Store(temp))
    ) {
      var got = new CompletableFuture<String>();
      Thread t = new Thread(() -> {
        try (var s = broker.accept()) {
          var in = new DataInputStream(s.getInputStream());
          read(in, 0x10);
          s.getOutputStream().write(new byte[] { 0x20, 2, 0, 0 });
          byte[] bytes = read(in, 0x30);
          var p = new DataInputStream(new ByteArrayInputStream(bytes));
          String topic = p.readUTF();
          got.complete(
            topic + ":" + new String(p.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)
          );
          read(in, 0xe0);
        } catch (Exception e) {
          got.completeExceptionally(e);
        }
      });
      t.setDaemon(true);
      t.start();
      var review = engine.mqtt.prepare(
        Json.obj()
          .put("endpoint", "mqtt://127.0.0.1:" + broker.getLocalPort())
          .put("topic", "fixture/topic")
          .put("payload", "fixture-雪")
      );
      var args = Json.obj().put("id", Json.text(review, "id")).put("approved", true);
      assertEquals("written-not-delivery-confirmed", engine.mqtt.send(args).path("state").asText());
      assertEquals("fixture/topic:fixture-雪", got.get(5, TimeUnit.SECONDS));
      assertThrows(Exception.class, () -> engine.mqtt.send(args));
    }
  }

  @Test
  void remotePlaintextAndWildcardsRefuse() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      assertThrows(Exception.class, () -> MqttInspector.endpoint("mqtt://example.com:1883"));
      assertThrows(Exception.class, () ->
        e.mqtt.prepare(
          Json.obj()
            .put("endpoint", "mqtt://127.0.0.1:1883")
            .put("topic", "a/#")
            .put("payload", "x")
        )
      );
      assertThrows(Exception.class, () -> e.mqtt.send(Json.obj().put("approved", true)));
    }
  }

  @Test
  void refusedConnackNeverPublishes() throws Exception {
    try (
      var broker = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
      var e = new Engine(new Store(temp))
    ) {
      var closed = new CompletableFuture<Integer>();
      Thread t = new Thread(() -> {
        try (var socket = broker.accept()) {
          socket.setSoTimeout(1000);
          read(new DataInputStream(socket.getInputStream()), 0x10);
          socket.getOutputStream().write(new byte[] { 32, 2, 0, 5 });
          closed.complete(socket.getInputStream().read());
        } catch (Exception err) {
          closed.completeExceptionally(err);
        }
      });
      t.setDaemon(true);
      t.start();
      var review = e.mqtt.prepare(
        Json.obj()
          .put("endpoint", "mqtt://127.0.0.1:" + broker.getLocalPort())
          .put("topic", "fixture/topic")
          .put("payload", "must-not-publish")
      );
      assertThrows(Exception.class, () ->
        e.mqtt.send(Json.obj().put("id", Json.text(review, "id")).put("approved", true))
      );
      assertEquals(-1, closed.get(3, TimeUnit.SECONDS));
    }
  }
}
