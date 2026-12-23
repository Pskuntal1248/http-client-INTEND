package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class OAuthTest {

  @TempDir
  Path temp;

  @Test
  void explicitExchangeStoresBearerWithoutReturningIt() throws Exception {
    Engine e = new Engine(new Store(temp));
    HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    s.createContext("/token", x -> {
      assertEquals("POST", x.getRequestMethod());
      assertTrue(x.getRequestHeaders().getFirst("Authorization").startsWith("Basic "));
      assertTrue(
        new String(x.getRequestBody().readAllBytes()).contains("grant_type=client_credentials")
      );
      byte[] b =
        "{\"access_token\":\"PRIVATE_BEARER\",\"token_type\":\"Bearer\",\"expires_in\":3600}".getBytes();
      x.sendResponseHeaders(200, b.length);
      x.getResponseBody().write(b);
      x.close();
    });
    s.start();
    try {
      e.secrets.put("request:r:oauthClient", "client-secret");
      var args = Json.obj()
        .put("requestId", "r")
        .put("endpoint", "http://127.0.0.1:" + s.getAddress().getPort() + "/token")
        .put("clientId", "fixture")
        .put("scope", "read")
        .put("approved", false);
      assertThrows(Exception.class, () -> OAuth.acquire(e, args));
      args.put("approved", true);
      String out = OAuth.acquire(e, args).toString();
      assertFalse(out.contains("PRIVATE_BEARER"));
      assertEquals("PRIVATE_BEARER", e.secrets.get("request:r:auth"));
      assertFalse(Files.exists(temp.resolve("workspace-v3.json")));
    } finally {
      s.stop(0);
      e.close();
    }
  }

  @Test
  void explicitRefreshRotatesWithoutReturningSecrets() throws Exception {
    Engine e = new Engine(new Store(temp));
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    java.util.concurrent.atomic.AtomicInteger calls =
      new java.util.concurrent.atomic.AtomicInteger();
    server.createContext("/token", x -> {
      String body = new String(x.getRequestBody().readAllBytes());
      assertTrue(body.contains("grant_type=refresh_token"));
      assertTrue(body.contains("refresh_token=old-refresh"));
      calls.incrementAndGet();
      byte[] b =
        "{\"access_token\":\"new-access\",\"refresh_token\":\"rotated-refresh\",\"token_type\":\"Bearer\",\"expires_in\":100}".getBytes();
      x.sendResponseHeaders(200, b.length);
      x.getResponseBody().write(b);
      x.close();
    });
    server.start();
    try {
      e.secrets.put("request:r:oauthClient", "secret");
      e.secrets.put("request:r:oauthRefresh", "old-refresh");
      var args = Json.obj()
        .put("requestId", "r")
        .put("clientId", "fixture")
        .put("endpoint", "http://127.0.0.1:" + server.getAddress().getPort() + "/token")
        .put("refresh", true)
        .put("approved", false);
      assertThrows(Exception.class, () -> OAuth.acquire(e, args));
      assertEquals(0, calls.get());
      args.put("approved", true);
      assertThrows(Exception.class, () -> OAuth.acquire(e, args));
      e.secrets.put("request:r:oauthEndpoint", args.path("endpoint").asText());
      e.secrets.put("request:r:oauthClientId", "fixture");
      String result = OAuth.acquire(e, args).toString();
      assertFalse(result.contains("new-access"));
      assertFalse(result.contains("rotated-refresh"));
      assertEquals("rotated-refresh", e.secrets.get("request:r:oauthRefresh"));
      assertEquals("new-access", e.secrets.get("request:r:auth"));
      assertEquals(1, calls.get());
    } finally {
      e.close();
      server.stop(0);
    }
  }
}
