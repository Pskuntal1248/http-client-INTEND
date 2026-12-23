package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

/** Public-client RFC8628, explicit start and manual cadence-enforced poll. */
final class DeviceOAuth {

  final Engine engine;
  final Map<String, State> states = new HashMap<>();

  record State(
    String requestId,
    String endpoint,
    String clientId,
    String code,
    long expires,
    long next,
    int interval
  ) {}

  DeviceOAuth(Engine e) {
    engine = e;
  }

  static URI endpoint(String text) {
    URI uri = Json.url(text, false);
    Json.require(
      uri.getRawQuery() == null && (uri.getScheme().equals("https") || Assistant.local(uri)),
      "OAuth endpoint requires HTTPS outside localhost,no query"
    );
    return uri;
  }

  JsonNode post(String endpoint, String body) throws Exception {
    return post(endpoint, body, true);
  }

  JsonNode post(String endpoint, String body, boolean accept400) throws Exception {
    HttpRequest r = HttpRequest.newBuilder(endpoint(endpoint))
      .timeout(Duration.ofSeconds(20))
      .header("Content-Type", "application/x-www-form-urlencoded")
      .header("Accept", "application/json")
      .POST(HttpRequest.BodyPublishers.ofString(body))
      .build();
    HttpResponse<InputStream> response = engine.http.send(
      r,
      HttpResponse.BodyHandlers.ofInputStream()
    );
    try (var in = response.body()) {
      var timer = engine.timer.schedule(
        () -> {
          try {
            in.close();
          } catch (Exception ignored) {}
        },
        20,
        TimeUnit.SECONDS
      );
      try {
        byte[] bytes = in.readNBytes(1024 * 1024 + 1);
        Json.require(bytes.length <= 1024 * 1024, "Device OAuth response exceeds1MB");
        Json.require(
          response.statusCode() == 200 || (accept400 && response.statusCode() == 400),
          "Device OAuth endpoint rejected response,no redirect/retry"
        );
        JsonNode data = SchemaCheck.parse(StandardCharsetsHelper.decode(bytes));
        Json.require(data.isObject(), "Device OAuth response must be object");
        return data;
      } finally {
        timer.cancel(false);
      }
    }
  }

  static final class StandardCharsetsHelper {

    static String decode(byte[] bytes) throws Exception {
      return java.nio.charset.StandardCharsets.UTF_8.newDecoder()
        .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
        .decode(java.nio.ByteBuffer.wrap(bytes))
        .toString();
    }
  }

  JsonNode start(JsonNode args) throws Exception {
    Json.require(engine.tokenBusy.compareAndSet(false, true), "OAuth exchange active");
    try {
      Json.require(
        args.path("approved").asBoolean(),
        "Approve exactdevice/endpoints/client/scopefirst"
      );
      String request = Json.text(args, "requestId"),
        device = Json.text(args, "deviceEndpoint"),
        token = Json.text(args, "tokenEndpoint"),
        client = Json.text(args, "clientId"),
        scope = Json.text(args, "scope");
      Json.require(
        !request.isBlank() &&
          request.length() <= 200 &&
          !client.isBlank() &&
          client.length() <= 500 &&
          scope.length() <= 2000,
        "Device OAuth inputs exceed bounds"
      );
      endpoint(device);
      endpoint(token);
      JsonNode response = post(
        device,
        "client_id=" +
          Engine.encode(client) +
          (scope.isBlank() ? "" : "&scope=" + Engine.encode(scope))
      );
      Json.require(!response.has("error"), "Device authorization endpoint refused request");
      String code = Json.text(response, "device_code"),
        user = Json.text(response, "user_code"),
        verification = Json.text(response, "verification_uri");
      Json.require(
        !code.isBlank() && code.length() <= 65536 && !user.isBlank() && user.length() <= 200,
        "Device/user codes invalid"
      );
      URI verify = endpoint(verification);
      Json.require(
        !verify.getScheme().equals("http") || Assistant.local(verify),
        "UnsafeverificationURL"
      );
      int expires = response.path("expires_in").asInt(),
        interval = response.path("interval").asInt(5);
      Json.require(
        response.path("expires_in").isIntegralNumber() &&
          expires >= 1 &&
          expires <= 3600 &&
          (!response.has("interval") || response.path("interval").isIntegralNumber()) &&
          interval >= 1 &&
          interval <= 300,
        "Device expiry/interval unsupported"
      );
      String id = UUID.randomUUID().toString();
      synchronized (this) {
        Json.require(!engine.closed, "Project closed");
        states.values().removeIf(s -> s.expires <= System.currentTimeMillis());
        Json.require(states.size() < 20, "Device session limit20; clear session first");
        states.put(
          id,
          new State(
            request,
            token,
            client,
            code,
            System.currentTimeMillis() + expires * 1000L,
            System.currentTimeMillis() + interval * 1000L,
            interval
          )
        );
      }
      return Json.obj()
        .put("id", id)
        .put("userCode", user)
        .put("verificationUri", verification)
        .put("expiresIn", expires)
        .put("interval", interval)
        .put(
          "note",
          "Open provider verification URI yourself and approve only the expected app/scope. Returned URI is provider data,not verified identity. Device code hidden. Poll manually after interval; no automatic requests."
        );
    } finally {
      engine.tokenBusy.set(false);
    }
  }

  JsonNode poll(JsonNode args) throws Exception {
    Json.require(engine.tokenBusy.compareAndSet(false, true), "OAuth exchange active");
    try {
      Json.require(args.path("approved").asBoolean(), "Approve explicit tokenpollfirst");
      String id = Json.text(args, "id");
      State state;
      synchronized (this) {
        state = states.get(id);
        Json.require(state != null, "Device session missing");
        if (System.currentTimeMillis() >= state.expires) {
          states.remove(id);
          throw new IllegalArgumentException("Device session expired; start again");
        }
        Json.require(System.currentTimeMillis() >= state.next, "Wait for device polling interval");
        states.put(
          id,
          new State(
            state.requestId,
            state.endpoint,
            state.clientId,
            state.code,
            state.expires,
            System.currentTimeMillis() + state.interval * 1000L,
            state.interval
          )
        );
      }
      JsonNode result = post(
        state.endpoint,
        "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=" +
          Engine.encode(state.code) +
          "&client_id=" +
          Engine.encode(state.clientId)
      );
      String error = Json.text(result, "error");
      synchronized (this) {
        Json.require(
          states.containsKey(id) && !engine.closed,
          "Device session cancelled/projectclosed"
        );
        if (error.equals("authorization_pending")) return Json.obj()
          .put("state", "pending")
          .put("interval", state.interval);
        if (error.equals("slow_down")) {
          int interval = Math.min(3600, state.interval + 5);
          states.put(
            id,
            new State(
              state.requestId,
              state.endpoint,
              state.clientId,
              state.code,
              state.expires,
              System.currentTimeMillis() + interval * 1000L,
              interval
            )
          );
          return Json.obj().put("state", "slow_down").put("interval", interval);
        }
        if (!error.isEmpty()) {
          states.remove(id);
          return Json.obj()
            .put(
              "state",
              Set.of("access_denied", "expired_token").contains(error) ? error : "error"
            )
            .put("note", "Device authorization ended. No further polling.");
        }
        String access = Json.text(result, "access_token");
        Json.require(
          !access.isBlank() &&
            access.length() <= 65536 &&
            !access.contains("\r") &&
            !access.contains("\n") &&
            Json.text(result, "token_type").equalsIgnoreCase("Bearer"),
          "Device endpoint needs valid Bearer access_token"
        );
        long expires = result.path("expires_in").asLong(0);
        engine.secrets.put("request:" + state.requestId + ":auth", access);
        if (expires > 0 && expires <= 31536000) engine.secrets.put(
          "request:" + state.requestId + ":authExpires",
          Long.toString(System.currentTimeMillis() + expires * 1000)
        );
        else engine.secrets.remove("request:" + state.requestId + ":authExpires");
        engine.secrets.remove("request:" + state.requestId + ":oauthRefresh");
        states.remove(id);
        return Json.obj()
          .put("state", "authorized")
          .put("expiresIn", expires)
          .put(
            "note",
            "Access token in this request session only. Refresh token intentionally not retained; public-client flow,manual reauthorization only. No API request sent."
          );
      }
    } finally {
      engine.tokenBusy.set(false);
    }
  }

  synchronized void cancel(String id) {
    states.remove(id);
  }

  synchronized void clear() {
    states.clear();
  }
}
