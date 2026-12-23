package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class MqttSubscribeTest {

  @TempDir
  Path temp;

  @Test
  void exactSubscribeRetainedMessageReplayAndNoWaitMessage() throws Exception {
    for (boolean message : new boolean[] { true, false })
      try (
        var broker = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
        var e = new Engine(new Store(temp))
      ) {
        var received = new CompletableFuture<String>();
        Thread t = new Thread(() -> {
          try (var socket = broker.accept()) {
            var in = new DataInputStream(socket.getInputStream());
            MqttInspectorTest.read(in, 16);
            socket.getOutputStream().write(new byte[] { 32, 2, 0, 0 });
            var data = new DataInputStream(
              new ByteArrayInputStream(MqttInspectorTest.read(in, 130))
            );
            assertEquals(1, data.readUnsignedShort());
            String topic = data.readUTF();
            assertEquals(0, data.readUnsignedByte());
            received.complete(topic);
            socket.getOutputStream().write(new byte[] { (byte) 144, 3, 0, 1, 0 });
            if (message) {
              var bytes = new ByteArrayOutputStream();
              var out = new DataOutputStream(bytes);
              MqttInspector.utf(out, topic);
              out.write("private-雪".getBytes(java.nio.charset.StandardCharsets.UTF_8));
              MqttInspector.packet(socket.getOutputStream(), 49, bytes.toByteArray());
            }
            MqttInspectorTest.read(in, 224);
          } catch (Exception x) {
            received.completeExceptionally(x);
          }
        });
        t.setDaemon(true);
        t.start();
        var review = e.subscription.prepare(
          Json.obj()
            .put("endpoint", "mqtt://127.0.0.1:" + broker.getLocalPort())
            .put("topic", "fixture/topic")
            .put("waitSeconds", 1)
        );
        var send = Json.obj().put("id", Json.text(review, "id")).put("approved", true);
        var result = e.subscription.receive(send);
        assertEquals("fixture/topic", received.get(3, TimeUnit.SECONDS));
        assertEquals(
          message ? "one-message-received" : "wait-ended-no-message",
          Json.text(result, "state")
        );
        if (message) {
          assertTrue(result.path("retained").asBoolean());
          assertEquals("private-雪", Json.text(result, "payload"));
        }
        assertThrows(Exception.class, () -> e.subscription.receive(send));
      }
  }

  @Test
  void validationAndOversizedPacketRefuse() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      assertThrows(Exception.class, () ->
        e.subscription.prepare(
          Json.obj()
            .put("endpoint", "mqtt://localhost:1883")
            .put("topic", "#")
            .put("waitSeconds", 1)
        )
      );
      assertThrows(Exception.class, () ->
        e.subscription.prepare(
          Json.obj()
            .put("endpoint", "mqtt://localhost:1883")
            .put("topic", "a")
            .put("waitSeconds", 11)
        )
      );
      assertThrows(Exception.class, () -> e.subscription.receive(Json.obj().put("approved", true)));
      assertThrows(Exception.class, () ->
        MqttSubscribe.read(
          new DataInputStream(
            new ByteArrayInputStream(new byte[] { 48, (byte) 255, (byte) 255, 127 })
          )
        )
      );
    }
  }

  @Test
  void changedPasswordRefusesBeforeConnectionAndReviewHidesIt() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      e.secrets.put("mqtt:subscribe:password", "private-password");
      var a = Json.obj()
        .put("endpoint", "mqtt://localhost:1")
        .put("topic", "fixture")
        .put("waitSeconds", 1)
        .put("username", "fixture-user");
      var r = e.subscription.prepare(a);
      assertFalse(r.toString().contains("private-password"));
      assertEquals("fixture-user", Json.text(r, "username"));
      e.secrets.put("mqtt:subscribe:password", "changed");
      assertTrue(
        assertThrows(Exception.class, () ->
          e.subscription.receive(Json.obj().put("id", Json.text(r, "id")).put("approved", true))
        )
          .getMessage()
          .contains("changed during review")
      );
      e.subscription.decline();
      assertEquals("", e.subscription.reviewedPassword);
    }
  }

  @Test
  void actualQos1MatchingPubackAndDuplicateFlag() throws Exception {
    try (
      var broker = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
      var e = new Engine(new Store(temp))
    ) {
      var got = new CompletableFuture<Integer>();
      Thread thread = new Thread(() -> {
        try (var socket = broker.accept()) {
          socket.setSoTimeout(4000);
          var in = new DataInputStream(socket.getInputStream());
          MqttInspectorTest.read(in, 16);
          socket.getOutputStream().write(new byte[] { 32, 2, 0, 0 });
          var sub = new DataInputStream(new ByteArrayInputStream(MqttInspectorTest.read(in, 130)));
          assertEquals(1, sub.readUnsignedShort());
          assertEquals("fixture", sub.readUTF());
          assertEquals(1, sub.readUnsignedByte());
          socket.getOutputStream().write(new byte[] { (byte) 144, 3, 0, 1, 1 });
          var b = new ByteArrayOutputStream();
          var out = new DataOutputStream(b);
          MqttInspector.utf(out, "fixture");
          out.writeShort(513);
          out.write("fixture-private-雪".getBytes(java.nio.charset.StandardCharsets.UTF_8));
          MqttInspector.packet(socket.getOutputStream(), 0x3b, b.toByteArray());
          var ack = new DataInputStream(new ByteArrayInputStream(MqttInspectorTest.read(in, 64)));
          got.complete(ack.readUnsignedShort());
          MqttInspectorTest.read(in, 224);
        } catch (Exception error) {
          got.completeExceptionally(error);
        }
      });
      thread.setDaemon(true);
      thread.start();
      var review = e.subscription.prepare(
        Json.obj()
          .put("endpoint", "mqtt://127.0.0.1:" + broker.getLocalPort())
          .put("topic", "fixture")
          .put("waitSeconds", 1)
          .put("qos", 1)
      );
      var result = e.subscription.receive(
        Json.obj().put("id", Json.text(review, "id")).put("approved", true)
      );
      assertEquals(513, got.get(3, TimeUnit.SECONDS));
      assertEquals(1, result.path("qos").asInt());
      assertTrue(result.path("duplicate").asBoolean());
      assertTrue(result.path("pubackWritten").asBoolean());
      assertEquals("fixture-private-雪", Json.text(result, "payload"));
    }
  }
}
