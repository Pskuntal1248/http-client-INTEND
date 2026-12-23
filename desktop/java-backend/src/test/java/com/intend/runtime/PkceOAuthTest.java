package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.net.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class PkceOAuthTest {

  @TempDir
  Path temp;

  @Test
  void s256KnownVectorAndLocalOnlyValidation() throws Exception {
    assertEquals(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      PkceOAuth.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")
    );
    try (var e = new Engine(new Store(temp))) {
      var a = Json.obj()
        .put("requestId", "r")
        .put("authorizationEndpoint", "https://example.test/auth")
        .put("tokenEndpoint", "https://example.test/token")
        .put("clientId", "c")
        .put("redirectUri", "http://127.0.0.1:5555/callback");
      var result = e.pkce.start(a);
      assertFalse(result.has("verifier"));
      assertEquals(1, e.pkce.flows.size());
      assertThrows(Exception.class, () ->
        e.pkce.start(a.deepCopy().put("redirectUri", "custom://callback"))
      );
      assertThrows(Exception.class, () ->
        e.pkce.start(a.deepCopy().put("authorizationEndpoint", "https://example.test/auth?x=1"))
      );
      e.pkce.cancel(Json.text(result, "id"));
      assertTrue(e.pkce.flows.isEmpty());
    }
  }

  @Test
  void exactExchangeStateReplaySecretsAndCancelRace() throws Exception {
    var server = com.sun.net.httpserver.HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    var calls = new AtomicInteger();
    var body = new AtomicReference<String>();
    var challenge = new AtomicReference<String>();
    var block = new AtomicBoolean();
    var arrived = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    server.createContext("/token", x -> {
      calls.incrementAndGet();
      body.set(
        new String(x.getRequestBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)
      );
      if (block.get()) {
        arrived.countDown();
        try {
          release.await(5, TimeUnit.SECONDS);
        } catch (Exception ignored) {}
      }
      byte[] b =
        "{\"access_token\":\"private-pkce-token\",\"token_type\":\"Bearer\",\"refresh_token\":\"discard-me\"}".getBytes();
      x.sendResponseHeaders(200, b.length);
      x.getResponseBody().write(b);
      x.close();
    });
    server.start();
    try (var e = new Engine(new Store(temp))) {
      String base = "http://127.0.0.1:" + server.getAddress().getPort();
      var a = Json.obj()
        .put("requestId", "r")
        .put("authorizationEndpoint", base + "/auth")
        .put("tokenEndpoint", base + "/token")
        .put("clientId", "client")
        .put("redirectUri", base + "/callback");
      var flow = e.pkce.start(a);
      var q = parse(URI.create(Json.text(flow, "authorizationUrl")).getRawQuery());
      challenge.set(q.get("code_challenge"));
      final String initialState = q.get("state");
      String cb = base + "/callback?code=private-code&state=" + q.get("state");
      var complete = Json.obj()
        .put("id", Json.text(flow, "id"))
        .put("callbackUrl", cb)
        .put("approved", true);
      assertThrows(Exception.class, () ->
        e.pkce.complete(complete.deepCopy().put("approved", false))
      );
      assertThrows(Exception.class, () ->
        e.pkce.complete(
          complete.deepCopy().put("callbackUrl", base + "/wrong?code=x&state=" + initialState)
        )
      );
      assertThrows(Exception.class, () ->
        e.pkce.complete(complete.deepCopy().put("callbackUrl", cb + "&state=duplicate"))
      );
      assertThrows(Exception.class, () ->
        e.pkce.complete(
          complete.deepCopy().put("callbackUrl", base + "/callback?code=x&state=wrong")
        )
      );
      assertEquals(0, calls.get());
      var result = e.pkce.complete(complete);
      assertEquals("authorized", Json.text(result, "state"));
      assertFalse(result.toString().contains("private-pkce-token"));
      var sent = parse(body.get());
      assertEquals("authorization_code", sent.get("grant_type"));
      assertEquals("private-code", sent.get("code"));
      assertEquals(challenge.get(), PkceOAuth.challenge(sent.get("code_verifier")));
      assertFalse(sent.containsKey("client_secret"));
      assertEquals("private-pkce-token", e.secrets.get("request:r:auth"));
      assertFalse(e.secrets.values().contains("discard-me"));
      assertThrows(Exception.class, () -> e.pkce.complete(complete));
      assertEquals(1, calls.get());
      var next = e.pkce.start(a);
      q = parse(URI.create(Json.text(next, "authorizationUrl")).getRawQuery());
      var c = Json.obj()
        .put("id", Json.text(next, "id"))
        .put("callbackUrl", base + "/callback?code=x&state=" + q.get("state"))
        .put("approved", true);
      e.secrets.clear();
      block.set(true);
      var executor = Executors.newSingleThreadExecutor();
      var future = executor.submit(() -> {
        try {
          e.pkce.complete(c);
          return false;
        } catch (Exception expected) {
          return true;
        }
      });
      assertTrue(arrived.await(5, TimeUnit.SECONDS));
      e.pkce.cancel(Json.text(next, "id"));
      release.countDown();
      assertTrue(future.get(5, TimeUnit.SECONDS));
      executor.shutdownNow();
      assertTrue(e.secrets.isEmpty());
      assertFalse(e.tokenBusy.get());
    } finally {
      release.countDown();
      server.stop(0);
    }
  }

  static Map<String, String> parse(String q) {
    Map<String, String> m = new HashMap<>();
    for (String p : q.split("&")) {
      String[] kv = p.split("=", 2);
      m.put(
        URLDecoder.decode(kv[0], java.nio.charset.StandardCharsets.UTF_8),
        URLDecoder.decode(kv[1], java.nio.charset.StandardCharsets.UTF_8)
      );
    }
    return m;
  }
}
