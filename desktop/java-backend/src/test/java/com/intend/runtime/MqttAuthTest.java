package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class MqttAuthTest {

  @TempDir
  Path root;

  @Test
  void exactConnectCredentialsHiddenReviewAndChangedSecretRefuses() throws Exception {
    try (
      var broker = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
      var e = new Engine(new Store(root))
    ) {
      e.secrets.put("mqtt:publish:password", "fixture-private-pass");
      var input = Json.obj()
        .put("endpoint", "mqtt://127.0.0.1:" + broker.getLocalPort())
        .put("username", "fixture-user")
        .put("topic", "t")
        .put("payload", "p");
      var review = e.mqtt.prepare(input);
      assertFalse(review.toString().contains("fixture-private-pass"));
      e.secrets.put("mqtt:publish:password", "changed");
      var bad = Json.obj().put("id", Json.text(review, "id")).put("approved", true);
      assertThrows(Exception.class, () -> e.mqtt.send(bad));
      e.secrets.put("mqtt:publish:password", "fixture-private-pass");
      review = e.mqtt.prepare(input);
      var got = new CompletableFuture<String>();
      Thread t = new Thread(() -> {
        try (var s = broker.accept()) {
          var in = new DataInputStream(s.getInputStream());
          var bytes = MqttInspectorTest.read(in, 16);
          var p = new DataInputStream(new ByteArrayInputStream(bytes));
          assertEquals("MQTT", p.readUTF());
          assertEquals(4, p.readUnsignedByte());
          assertEquals(194, p.readUnsignedByte());
          p.readUnsignedShort();
          p.readUTF();
          got.complete(p.readUTF() + ":" + p.readUTF());
          s.getOutputStream().write(new byte[] { 32, 2, 0, 0 });
          MqttInspectorTest.read(in, 48);
          MqttInspectorTest.read(in, 224);
        } catch (Exception ex) {
          got.completeExceptionally(ex);
        }
      });
      t.setDaemon(true);
      t.start();
      e.mqtt.send(Json.obj().put("id", Json.text(review, "id")).put("approved", true));
      assertEquals("fixture-user:fixture-private-pass", got.get(3, TimeUnit.SECONDS));
    }
  }
}
