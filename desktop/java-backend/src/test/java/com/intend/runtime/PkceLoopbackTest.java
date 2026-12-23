package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.net.http.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class PkceLoopbackTest {

  @TempDir
  Path temp;

  Engine e;
  HttpServer provider;
  String base;
  AtomicInteger posts = new AtomicInteger();
  HttpClient http = HttpClient.newHttpClient();

  @BeforeEach
  void setup() throws Exception {
    e = new Engine(new Store(temp));
    provider = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    provider.createContext("/token", x -> {
      posts.incrementAndGet();
      String body = new String(x.getRequestBody().readAllBytes());
      assertTrue(
        body.contains("code_verifier=") && body.contains("redirect_uri=http%3A%2F%2F127.0.0.1")
      );
      byte[] bytes =
        "{\"access_token\":\"fixture-loopback-token\",\"token_type\":\"Bearer\",\"expires_in\":60}".getBytes();
      x.sendResponseHeaders(200, bytes.length);
      x.getResponseBody().write(bytes);
      x.close();
    });
    provider.start();
    base = "http://127.0.0.1:" + provider.getAddress().getPort();
  }

  @AfterEach
  void close() {
    e.close();
    provider.stop(0);
  }

  JsonNode start() throws Exception {
    return e.pkce.loopback.start(
      Json.obj()
        .put("requestId", "r1")
        .put("authorizationEndpoint", base + "/authorize")
        .put("tokenEndpoint", base + "/token")
        .put("clientId", "fixture")
        .put("scope", "read")
    );
  }

  int get(String url) throws Exception {
    return http
      .send(
        HttpRequest.newBuilder(URI.create(url)).GET().build(),
        HttpResponse.BodyHandlers.ofString()
      )
      .statusCode();
  }

  @Test
  void stateValidatedPrivateCaptureExplicitExchangeAndSingleUse() throws Exception {
    var flow = start();
    String id = Json.text(flow, "id"),
      redirect = Json.text(flow, "redirectUri"),
      state = e.pkce.flows.get(id).state();
    assertTrue(redirect.startsWith("http://127.0.0.1:"));
    assertEquals(400, get(redirect + "?state=wrong&code=test"));
    assertFalse(e.pkce.loopback.poll(id).path("received").asBoolean());
    assertEquals(0, posts.get());
    assertEquals(200, get(redirect + "?state=" + state + "&code=fixture-code"));
    assertTrue(e.pkce.loopback.poll(id).path("received").asBoolean());
    assertFalse(e.pkce.loopback.poll(id).toString().contains("fixture-code"));
    assertEquals(0, posts.get());
    var result = e.pkce.complete(
      Json.obj().put("id", id).put("loopback", true).put("approved", true)
    );
    assertEquals("authorized", Json.text(result, "state"));
    assertEquals(1, posts.get());
    assertEquals("fixture-loopback-token", e.secrets.get("request:r1:auth"));
    assertThrows(Exception.class, () ->
      e.pkce.complete(Json.obj().put("id", id).put("loopback", true).put("approved", true))
    );
  }

  @Test
  void wrongPathDuplicateParametersDenialCancelAndClear() throws Exception {
    var flow = start();
    String id = Json.text(flow, "id"),
      redirect = Json.text(flow, "redirectUri"),
      state = e.pkce.flows.get(id).state();
    assertEquals(400, get(redirect + "bad?state=" + state + "&code=fixture"));
    assertEquals(400, get(redirect + "?state=" + state + "&state=" + state + "&code=fixture"));
    assertEquals(200, get(redirect + "?state=" + state + "&error=access_denied"));
    assertEquals(
      "denied",
      Json.text(
        e.pkce.complete(Json.obj().put("id", id).put("loopback", true).put("approved", true)),
        "state"
      )
    );
    assertEquals(0, posts.get());
    var cancelled = start();
    String cancelledId = Json.text(cancelled, "id");
    e.pkce.cancel(cancelledId);
    assertThrows(Exception.class, () -> e.pkce.loopback.poll(cancelledId));
    var cleared = start();
    e.clear();
    assertTrue(e.pkce.loopback.listeners.isEmpty());
    assertTrue(e.pkce.flows.isEmpty());
    assertThrows(Exception.class, () -> get(Json.text(cleared, "redirectUri")));
  }

  @Test
  void expiryStopsSocketAndDiscardsCapturedCode() throws Exception {
    var flow = start();
    String id = Json.text(flow, "id"),
      redirect = Json.text(flow, "redirectUri"),
      state = e.pkce.flows.get(id).state();
    assertEquals(200, get(redirect + "?state=" + state + "&code=expired-private-code"));
    var listener = e.pkce.loopback.listeners.get(id);
    e.pkce.loopback.expire(listener);
    assertFalse(e.pkce.loopback.listeners.containsKey(id));
    assertFalse(e.pkce.flows.containsKey(id));
    assertNull(listener.callback);
    assertThrows(Exception.class, () -> e.pkce.loopback.callback(id));
    assertThrows(Exception.class, () -> get(redirect));
    assertEquals(0, posts.get());
  }

  @Test
  void hostMethodRejectionLimitStopsListenerAndPrivateResponse() throws Exception {
    var flow = start();
    String id = Json.text(flow, "id"),
      redirect = Json.text(flow, "redirectUri"),
      state = e.pkce.flows.get(id).state();
    URI uri = URI.create(redirect);
    try (Socket socket = new Socket("127.0.0.1", uri.getPort())) {
      socket.setSoTimeout(2000);
      socket
        .getOutputStream()
        .write(
          (
            "GET " +
            uri.getRawPath() +
            "?state=" +
            state +
            "&code=DO_NOT_ECHO HTTP/1.1\r\nHost: attacker.invalid\r\nConnection: close\r\n\r\n"
          ).getBytes()
        );
      String response = new String(socket.getInputStream().readAllBytes());
      assertTrue(response.contains("400"));
      assertFalse(response.contains("DO_NOT_ECHO"));
    }
    assertEquals(
      400,
      http
        .send(
          HttpRequest.newBuilder(URI.create(redirect + "?state=" + state + "&code=test"))
            .POST(HttpRequest.BodyPublishers.noBody())
            .build(),
          HttpResponse.BodyHandlers.ofString()
        )
        .statusCode()
    );
    for (int n = 0; n < 18; n++) assertEquals(400, get(redirect + "?state=wrong&code=test"));
    assertTrue(e.pkce.loopback.poll(id).path("closed").asBoolean());
    assertFalse(e.pkce.loopback.poll(id).path("received").asBoolean());
    assertThrows(Exception.class, () -> get(redirect));
    assertEquals(0, posts.get());
  }
}
