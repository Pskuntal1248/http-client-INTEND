package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;

/** Manual public-client authorization-code S256 flow. No callback listener or browser automation. */
final class PkceOAuth {

  final PkceLoopback loopback = new PkceLoopback(this);
  final Engine engine;
  final Map<String, Flow> flows = new HashMap<>(),
    exchanges = new HashMap<>();

  record Flow(
    String request,
    String token,
    String client,
    String redirect,
    String state,
    String verifier,
    long expires
  ) {}

  PkceOAuth(Engine e) {
    engine = e;
  }

  static String random() {
    byte[] b = new byte[32];
    new SecureRandom().nextBytes(b);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
  }

  static String challenge(String verifier) throws Exception {
    return Base64.getUrlEncoder()
      .withoutPadding()
      .encodeToString(
        MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII))
      );
  }

  synchronized JsonNode start(JsonNode a) throws Exception {
    String request = Json.text(a, "requestId"),
      auth = Json.text(a, "authorizationEndpoint"),
      token = Json.text(a, "tokenEndpoint"),
      client = Json.text(a, "clientId"),
      redirect = Json.text(a, "redirectUri"),
      scope = Json.text(a, "scope");
    Json.require(
      !engine.closed &&
        !request.isBlank() &&
        request.length() <= 200 &&
        !client.isBlank() &&
        client.length() <= 500 &&
        scope.length() <= 2000,
      "PKCE request/client required; input exceeds bounds"
    );
    DeviceOAuth.endpoint(auth);
    DeviceOAuth.endpoint(token);
    DeviceOAuth.endpoint(redirect);
    Json.require(
      auth.length() <= 4096 && token.length() <= 4096 && redirect.length() <= 4096,
      "PKCE endpoints exceed bounds"
    );
    flows.values().removeIf(f -> f.expires < System.currentTimeMillis());
    Json.require(flows.size() < 20, "PKCE session limit20;cancel old flows");
    String id = UUID.randomUUID().toString(),
      state = random(),
      verifier = random();
    flows.put(
      id,
      new Flow(
        request,
        token,
        client,
        redirect,
        state,
        verifier,
        System.currentTimeMillis() + 600000
      )
    );
    String url =
      auth +
      "?response_type=code&client_id=" +
      Engine.encode(client) +
      "&redirect_uri=" +
      Engine.encode(redirect) +
      "&scope=" +
      Engine.encode(scope) +
      "&state=" +
      state +
      "&code_challenge=" +
      challenge(verifier) +
      "&code_challenge_method=S256";
    return Json.obj()
      .put("id", id)
      .put("authorizationUrl", url)
      .put("expiresIn", 600)
      .put(
        "note",
        "Local URL prepared. No network request. Verify provider/app/scope before opening yourself. No listener: paste full callback URL manually. S256 verifier hidden in memory."
      );
  }

  static Map<String, String> query(URI uri) {
    Json.require(
      uri.getRawQuery() != null && uri.getRawQuery().length() <= 32768,
      "Callback query missing/oversized"
    );
    Map<String, String> result = new HashMap<>();
    for (String part : uri.getRawQuery().split("&", -1)) {
      String[] pair = part.split("=", 2);
      Json.require(pair.length == 2, "Malformed callback query");
      String key = URLDecoder.decode(pair[0], StandardCharsets.UTF_8),
        value = URLDecoder.decode(pair[1], StandardCharsets.UTF_8);
      Json.require(
        Set.of("code", "state", "error", "error_description", "error_uri").contains(key) &&
          result.putIfAbsent(key, value) == null,
        "Unsupported/duplicate callback parameter"
      );
    }
    return result;
  }

  JsonNode complete(JsonNode a) throws Exception {
    Json.require(engine.tokenBusy.compareAndSet(false, true), "OAuth exchange active");
    try {
      Json.require(a.path("approved").asBoolean(), "Review and approve exact token exchange first");
      String id = Json.text(a, "id"),
        callback = a.path("loopback").asBoolean()
          ? loopback.callback(Json.text(a, "id"))
          : Json.text(a, "callbackUrl");
      Flow f;
      synchronized (this) {
        f = flows.get(id);
        Json.require(
          f != null && f.expires > System.currentTimeMillis() && !engine.closed,
          "PKCE flow missing/expired"
        );
      }
      Json.require(callback.length() <= 32768, "Callback URL oversized");
      URI uri = Json.url(callback, false);
      Json.require(
        uri.getRawFragment() == null && uri.getRawQuery() != null,
        "Callback must have query and no fragment"
      );
      Json.require(
        callback.substring(0, callback.indexOf('?')).equals(f.redirect),
        "Callback redirect differs from reviewed redirect URI"
      );
      Map<String, String> q = query(uri);
      Json.require(
        MessageDigest.isEqual(
          f.state.getBytes(StandardCharsets.UTF_8),
          q.getOrDefault("state", "").getBytes(StandardCharsets.UTF_8)
        ),
        "PKCE state mismatch; no exchange sent"
      );
      synchronized (this) {
        Json.require(flows.remove(id) == f, "PKCE flow cancelled/used");
        exchanges.put(id, f);
      }
      if (q.containsKey("error")) return Json.obj()
        .put("state", "denied")
        .put("note", "Authorization error returned. Flow ended; no token exchange sent.");
      String code = q.getOrDefault("code", "");
      Json.require(
        !code.isBlank() && code.length() <= 16384,
        "Authorization code missing/oversized"
      );
      JsonNode result = engine.device.post(
        f.token,
        "grant_type=authorization_code&client_id=" +
          Engine.encode(f.client) +
          "&redirect_uri=" +
          Engine.encode(f.redirect) +
          "&code=" +
          Engine.encode(code) +
          "&code_verifier=" +
          Engine.encode(f.verifier),
        false
      );
      String access = Json.text(result, "access_token");
      Json.require(
        !result.has("error") &&
          !access.isBlank() &&
          access.length() <= 65536 &&
          !access.contains("\r") &&
          !access.contains("\n") &&
          Json.text(result, "token_type").equalsIgnoreCase("Bearer"),
        "PKCE token exchange refused/invalid bearer; restart flow, no retry"
      );
      synchronized (this) {
        Json.require(
          !engine.closed && f.expires > System.currentTimeMillis() && exchanges.remove(id) == f,
          "Flow cancelled/project closed; token discarded"
        );
        engine.secrets.put("request:" + f.request + ":auth", access);
        engine.secrets.remove("request:" + f.request + ":oauthRefresh");
        long expires = result.path("expires_in").asLong();
        if (expires > 0 && expires <= 31536000) engine.secrets.put(
          "request:" + f.request + ":authExpires",
          Long.toString(System.currentTimeMillis() + expires * 1000)
        );
        else engine.secrets.remove("request:" + f.request + ":authExpires");
      }
      return Json.obj()
        .put("state", "authorized")
        .put(
          "note",
          "Bearer token stored only in request session. Refresh token discarded. No API request or automatic retry."
        );
    } finally {
      loopback.cancel(Json.text(a, "id"));
      synchronized (this) {
        exchanges.remove(Json.text(a, "id"));
      }
      engine.tokenBusy.set(false);
    }
  }

  void cancel(String id) {
    loopback.cancel(id);
    synchronized (this) {
      flows.remove(id);
      exchanges.remove(id);
    }
  }

  void clear() {
    loopback.clear();
    synchronized (this) {
      flows.clear();
      exchanges.clear();
    }
  }
}
