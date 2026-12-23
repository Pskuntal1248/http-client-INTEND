package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class MqttQos1Test {

  @TempDir
  Path temp;

  @Test
  void matchingPubackAndNoReplay() throws Exception {
    try (
      var broker = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
      var e = new Engine(new Store(temp))
    ) {
      var got = new CompletableFuture<String>();
      Thread t = new Thread(() -> {
        try (var socket = broker.accept()) {
          var in = new DataInputStream(socket.getInputStream());
          MqttInspectorTest.read(in, 16);
          socket.getOutputStream().write(new byte[] { 32, 2, 0, 0 });
          var data = new DataInputStream(
            new ByteArrayInputStream(MqttInspectorTest.read(in, 0x32))
          );
          String topic = data.readUTF();
          assertEquals(1, data.readUnsignedShort());
          got.complete(
            topic + ":" + new String(data.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)
          );
          socket.getOutputStream().write(new byte[] { 64, 2, 0, 1 });
          MqttInspectorTest.read(in, 0xe0);
        } catch (Exception x) {
          got.completeExceptionally(x);
        }
      });
      t.setDaemon(true);
      t.start();
      var review = e.mqtt.prepare(
        Json.obj()
          .put("endpoint", "mqtt://127.0.0.1:" + broker.getLocalPort())
          .put("topic", "fixture/topic")
          .put("payload", "雪")
          .put("qos", 1)
      );
      assertEquals(1, review.path("qos").asInt());
      assertTrue(review.path("effect").asText().contains("PUBACK"));
      var send = Json.obj().put("id", Json.text(review, "id")).put("approved", true);
      assertEquals(
        "broker-acknowledged-not-subscriber-confirmed",
        e.mqtt.send(send).path("state").asText()
      );
      assertEquals("fixture/topic:雪", got.get(5, TimeUnit.SECONDS));
      assertThrows(Exception.class, () -> e.mqtt.send(send));
    }
  }

  @Test
  void mismatchedAckUnknownNotRetryAndInvalidQosRefuses() throws Exception {
    try (
      var broker = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
      var e = new Engine(new Store(temp))
    ) {
      var closed = new CompletableFuture<Integer>();
      Thread t = new Thread(() -> {
        try (var socket = broker.accept()) {
          socket.setSoTimeout(1000);
          var in = new DataInputStream(socket.getInputStream());
          MqttInspectorTest.read(in, 16);
          socket.getOutputStream().write(new byte[] { 32, 2, 0, 0 });
          MqttInspectorTest.read(in, 0x32);
          socket.getOutputStream().write(new byte[] { 64, 2, 0, 2 });
          closed.complete(in.read());
        } catch (Exception x) {
          closed.completeExceptionally(x);
        }
      });
      t.setDaemon(true);
      t.start();
      var args = Json.obj()
        .put("endpoint", "mqtt://127.0.0.1:" + broker.getLocalPort())
        .put("topic", "a")
        .put("payload", "x")
        .put("qos", 1);
      assertThrows(Exception.class, () -> e.mqtt.prepare(args.deepCopy().put("qos", 2)));
      assertThrows(Exception.class, () -> e.mqtt.prepare(args.deepCopy().put("qos", 1.5)));
      var r = e.mqtt.prepare(args);
      var error = assertThrows(Exception.class, () ->
        e.mqtt.send(Json.obj().put("id", Json.text(r, "id")).put("approved", true))
      );
      assertTrue(error.getMessage().contains("unknown"));
      assertEquals(-1, closed.get(3, TimeUnit.SECONDS));
    }
  }
}
