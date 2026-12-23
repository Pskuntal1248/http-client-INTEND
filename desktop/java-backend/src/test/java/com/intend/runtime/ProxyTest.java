package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class ProxyTest {

  @TempDir
  Path temp;

  @Test
  void actualProxyOnlyNoDirectFallback() throws Exception {
    try (
      var server = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
      var runtime = new Runtime(temp)
    ) {
      var got = new CompletableFuture<String>();
      Thread thread = new Thread(() -> {
        try (var socket = server.accept()) {
          var reader = new BufferedReader(new InputStreamReader(socket.getInputStream()));
          String line = reader.readLine(),
            h;
          while ((h = reader.readLine()) != null && !h.isEmpty()) {}
          got.complete(line);
          socket
            .getOutputStream()
            .write(
              "HTTP/1.1 200 OK\r\nContent-Length: 8\r\nConnection: close\r\n\r\nproxy-ok".getBytes()
            );
        } catch (Exception e) {
          got.completeExceptionally(e);
        }
      });
      thread.setDaemon(true);
      thread.start();
      String token = Json.text(
        runtime.dispatch("load_workspace", Json.obj(), null),
        "sessionToken"
      );
      var request = new RuntimeTest()
        .req("/proxy")
        .put("url", "http://target.invalid/resource?q=1")
        .put("proxyUrl", "http://127.0.0.1:" + server.getLocalPort());
      var args = Json.obj();
      args.set("request", request);
      args.set("environment", Json.empty().path("environments").get(0));
      String id = runtime.dispatch("start_request", args, token).asText();
      assertEquals("GET http://target.invalid/resource?q=1 HTTP/1.1", got.get(5, TimeUnit.SECONDS));
      for (int i = 0; i < 100; i++) {
        var run = runtime.dispatch("poll_run", Json.obj().put("id", id), token);
        if (run.path("state").asText().equals("complete")) {
          assertEquals("proxy-ok", run.path("body").asText());
          return;
        }
        Thread.sleep(20);
      }
      fail("Proxy did not complete");
    }
  }

  @Test
  void rejectsCredentialsSOCKSAndPaths() {
    var r = new RuntimeTest().req("/ok");
    for (String proxy : new String[] {
      "socks://localhost:1080",
      "http://user:pass@localhost:8080",
      "http://localhost:8080/path",
      "http://localhost",
    }) {
      r.put("proxyUrl", proxy);
      assertThrows(Exception.class, () -> Json.validateRequest(r));
    }
    r.put("proxyUrl", "http://localhost:8080").put("protocol", "websocket");
    assertThrows(Exception.class, () -> Json.validateRequest(r));
  }

  @Test
  void unreachableProxyNeverFallsBackDirect() throws Exception {
    var direct = com.sun.net.httpserver.HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    var count = new java.util.concurrent.atomic.AtomicInteger();
    direct.createContext("/", x -> {
      count.incrementAndGet();
      x.sendResponseHeaders(200, -1);
      x.close();
    });
    direct.start();
    int unused;
    try (var socket = new ServerSocket(0)) {
      unused = socket.getLocalPort();
    }
    try (var runtime = new Runtime(temp)) {
      String token = Json.text(
        runtime.dispatch("load_workspace", Json.obj(), null),
        "sessionToken"
      );
      var r = new RuntimeTest()
        .req("/")
        .put("url", "http://127.0.0.1:" + direct.getAddress().getPort() + "/")
        .put("proxyUrl", "http://127.0.0.1:" + unused)
        .put("timeoutMs", 2000);
      var args = Json.obj();
      args.set("request", r);
      args.set("environment", Json.empty().path("environments").get(0));
      String id = runtime.dispatch("start_request", args, token).asText();
      for (int i = 0; i < 200; i++) {
        var run = runtime.dispatch("poll_run", Json.obj().put("id", id), token);
        if (run.path("state").asText().equals("error")) {
          assertEquals(0, count.get());
          return;
        }
        Thread.sleep(20);
      }
      fail("Proxy failure did not settle");
    } finally {
      direct.stop(0);
    }
  }
}
