package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.net.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class DeviceOAuthTest {

  @TempDir
  Path temp;

  @Test
  void manualIntervalPendingSlowdownAndNoTokenDisclosure() throws Exception {
    var server = com.sun.net.httpserver.HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    var polls = new AtomicInteger();
    server.createContext("/device", x -> {
      byte[] b =
        "{\"device_code\":\"fixture-private-code\",\"user_code\":\"USER-CODE\",\"verification_uri\":\"http://localhost/verify\",\"expires_in\":600,\"interval\":1}".getBytes();
      x.sendResponseHeaders(200, b.length);
      x.getResponseBody().write(b);
      x.close();
    });
    server.createContext("/token", x -> {
      int n = polls.incrementAndGet();
      String value =
        n == 1
          ? "{\"error\":\"authorization_pending\"}"
          : n == 2
            ? "{\"error\":\"slow_down\"}"
            : "{\"access_token\":\"fixture-private-token\",\"token_type\":\"Bearer\",\"expires_in\":3600}";
      byte[] b = value.getBytes();
      x.sendResponseHeaders(n < 3 ? 400 : 200, b.length);
      x.getResponseBody().write(b);
      x.close();
    });
    server.start();
    try (var e = new Engine(new Store(temp))) {
      String base = "http://127.0.0.1:" + server.getAddress().getPort();
      var r = e.device.start(
        Json.obj()
          .put("approved", true)
          .put("requestId", "r")
          .put("deviceEndpoint", base + "/device")
          .put("tokenEndpoint", base + "/token")
          .put("clientId", "fixture-client")
      );
      assertFalse(r.toString().contains("fixture-private-code"));
      var args = Json.obj().put("id", Json.text(r, "id")).put("approved", true);
      assertThrows(Exception.class, () -> e.device.poll(args));
      assertEquals(0, polls.get());
      Thread.sleep(1050);
      assertEquals("pending", e.device.poll(args).path("state").asText());
      Thread.sleep(1050);
      assertEquals(6, e.device.poll(args).path("interval").asInt());
      assertThrows(Exception.class, () -> e.device.poll(args));
      assertEquals(2, polls.get());
      Thread.sleep(6050);
      var result = e.device.poll(args);
      assertEquals("authorized", result.path("state").asText());
      assertFalse(result.toString().contains("fixture-private-token"));
      assertEquals("fixture-private-token", e.secrets.get("request:r:auth"));
      assertThrows(Exception.class, () -> e.device.poll(args));
    } finally {
      server.stop(0);
    }
  }
}
