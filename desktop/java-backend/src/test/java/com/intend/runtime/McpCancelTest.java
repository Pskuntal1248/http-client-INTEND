package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class McpCancelTest {

  @TempDir
  Path temp;

  @Test
  void cancelPendingHeadersForgetsSessionAndDoesNotRetry() throws Exception {
    AtomicInteger count = new AtomicInteger();
    CountDownLatch seen = new CountDownLatch(1);
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(
      Executors.newCachedThreadPool(r -> {
        var t = new Thread(r);
        t.setDaemon(true);
        return t;
      })
    );
    server.createContext("/mcp", x -> {
      count.incrementAndGet();
      seen.countDown();
      try {
        Thread.sleep(2000);
        x.sendResponseHeaders(204, -1);
      } catch (Exception ignored) {
      } finally {
        x.close();
      }
    });
    server.start();
    try (var e = new Engine(new Store(temp))) {
      var a = Json.obj()
        .put("endpoint", "http://127.0.0.1:" + server.getAddress().getPort() + "/mcp")
        .put("method", "tools/list");
      a.set("params", Json.obj());
      var r = e.mcp.prepare(a);
      var task = CompletableFuture.supplyAsync(() -> {
        try {
          return e.mcp.send(Json.obj().put("id", Json.text(r, "id")).put("approved", true));
        } catch (Exception ex) {
          throw new CompletionException(ex);
        }
      });
      assertTrue(seen.await(2, TimeUnit.SECONDS));
      e.mcp.cancel();
      assertThrows(Exception.class, () -> task.get(2, TimeUnit.SECONDS));
      assertEquals(1, count.get());
      assertEquals("none", e.mcp.phase);
      assertNull(e.mcp.review);
      assertFalse(e.mcp.busy.get());
      assertThrows(Exception.class, () ->
        e.mcp.send(Json.obj().put("id", Json.text(r, "id")).put("approved", true))
      );
      assertEquals(1, count.get());
    } finally {
      server.stop(0);
    }
  }
}
