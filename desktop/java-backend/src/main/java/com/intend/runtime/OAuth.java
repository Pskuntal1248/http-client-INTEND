package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/** Explicit manual client-credentials token exchange. No browser, refresh, discovery, redirect or silent retry. */
final class OAuth {

  static ObjectNode acquire(Engine engine, JsonNode args) throws Exception {
    Json.require(engine.tokenBusy.compareAndSet(false, true), "OAuth exchange already active");
    try {
      return exchange(engine, args);
    } finally {
      engine.tokenBusy.set(false);
    }
  }

  static ObjectNode exchange(Engine engine, JsonNode args) throws Exception {
    Json.require(
      args.path("approved").asBoolean(),
      "Review the token endpoint and approve this exchange first"
    );
    String requestId = Json.text(args, "requestId"),
      endpoint = Json.text(args, "endpoint"),
      clientId = Json.text(args, "clientId"),
      scope = Json.text(args, "scope");
    Json.require(
      !requestId.isBlank() &&
        !clientId.isBlank() &&
        clientId.length() <= 500 &&
        scope.length() <= 2000,
      "Request/client ID required; input exceeds limit"
    );
    URI uri = Json.url(endpoint, false);
    Json.require(
      uri.getScheme().equals("https") ||
        java.util.Set.of("localhost", "127.0.0.1", "[::1]").contains(uri.getHost()),
      "OAuth token endpoint requires HTTPS outside local development"
    );
    boolean refresh = args.path("refresh").asBoolean();
    String refreshToken = engine.secrets.getOrDefault("request:" + requestId + ":oauthRefresh", "");
    if (refresh) {
      Json.require(!refreshToken.isBlank(), "No session refresh token. Re-authorize first.");
      Json.require(
        endpoint.equals(engine.secrets.get("request:" + requestId + ":oauthEndpoint")) &&
          clientId.equals(engine.secrets.get("request:" + requestId + ":oauthClientId")),
        "Refresh endpoint/client changed. Re-authorize before disclosing refresh token."
      );
    }
    String clientSecret = engine.secrets.getOrDefault("request:" + requestId + ":oauthClient", "");
    Json.require(!clientSecret.isEmpty(), "Enter this session's OAuth client secret");
    String body =
      (refresh
        ? "grant_type=refresh_token&refresh_token=" + Engine.encode(refreshToken)
        : "grant_type=client_credentials") +
      (scope.isBlank() ? "" : "&scope=" + Engine.encode(scope));
    HttpRequest request = HttpRequest.newBuilder(uri)
      .timeout(Duration.ofSeconds(20))
      .header("Content-Type", "application/x-www-form-urlencoded")
      .header("Accept", "application/json")
      .header(
        "Authorization",
        "Basic " +
          java.util.Base64.getEncoder().encodeToString(
            (
              URLEncoder.encode(clientId, StandardCharsets.UTF_8) +
              ":" +
              URLEncoder.encode(clientSecret, StandardCharsets.UTF_8)
            ).getBytes(StandardCharsets.UTF_8)
          )
      )
      .POST(HttpRequest.BodyPublishers.ofString(body))
      .build();
    HttpClient client = HttpClient.newBuilder()
      .connectTimeout(Duration.ofSeconds(10))
      .followRedirects(HttpClient.Redirect.NEVER)
      .build();
    HttpResponse<InputStream> response = client.send(
      request,
      HttpResponse.BodyHandlers.ofInputStream()
    );
    byte[] bytes;
    try (InputStream stream = response.body()) {
      var timer = java.util.concurrent.Executors.newSingleThreadScheduledExecutor();
      var timeout = timer.schedule(
        () -> {
          try {
            stream.close();
          } catch (IOException ignored) {}
        },
        20,
        java.util.concurrent.TimeUnit.SECONDS
      );
      try {
        bytes = stream.readNBytes(1024 * 1024 + 1);
      } finally {
        timeout.cancel(false);
        timer.shutdownNow();
      }
    }
    Json.require(
      response.statusCode() == 200 && bytes.length <= 1024 * 1024,
      "OAuth endpoint rejected the exchange or response exceeds 1 MB. No redirect or retry performed."
    );
    JsonNode token = Json.M.readTree(bytes);
    String value = Json.text(token, "access_token");
    Json.require(
      value.length() <= 65536 &&
        !value.isBlank() &&
        Json.text(token, "token_type").equalsIgnoreCase("bearer"),
      "OAuth response needs a Bearer access_token"
    );
    synchronized (engine) {
      Json.require(!engine.closed, "Project closed during exchange. Token was not stored.");
      Json.require(!value.contains("\r") && !value.contains("\n"), "Invalid bearer token");
      String rotated = Json.text(token, "refresh_token");
      Json.require(
        rotated.length() <= 65536 && !rotated.contains("\r") && !rotated.contains("\n"),
        "Invalid refresh token"
      );
      engine.secrets.put("request:" + requestId + ":auth", value);
      engine.secrets.put("request:" + requestId + ":oauthEndpoint", endpoint);
      engine.secrets.put("request:" + requestId + ":oauthClientId", clientId);
      if (!rotated.isBlank()) engine.secrets.put("request:" + requestId + ":oauthRefresh", rotated);
      else if (!refresh) engine.secrets.remove("request:" + requestId + ":oauthRefresh");
      long expires = token.path("expires_in").asLong(0);
      if (expires > 0 && expires <= 31_536_000) engine.secrets.put(
        "request:" + requestId + ":authExpires",
        Long.toString(System.currentTimeMillis() + expires * 1000)
      );
      else engine.secrets.remove("request:" + requestId + ":authExpires");
    }
    return Json.obj()
      .put(
        "message",
        "Bearer token saved in this project session. No API request sent. No automatic refresh."
      )
      .put("canRefresh", engine.secrets.containsKey("request:" + requestId + ":oauthRefresh"))
      .put("expiresIn", token.path("expires_in").asLong(0));
  }
}
