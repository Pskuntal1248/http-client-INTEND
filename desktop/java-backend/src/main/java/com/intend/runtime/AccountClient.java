package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;

/** No credentials or workspace data cross the frontend bridge. Session is memory-only. */
final class AccountClient {

  final String origin;
  final HttpClient http = HttpClient.newBuilder()
    .connectTimeout(Duration.ofSeconds(5))
    .followRedirects(HttpClient.Redirect.NEVER)
    .build();
  String session = "";
  ObjectNode attempt;
  String authorization = "";
  final String configurationError;

  AccountClient(String configured) {
    String candidate = configured == null ? "" : configured,
      error = "";
    try {
      if (!candidate.isEmpty()) {
        URI u = URI.create(candidate);
        Json.require(
          u.getUserInfo() == null &&
            u.getQuery() == null &&
            u.getFragment() == null &&
            (u.getPath().isEmpty() || u.getPath().equals("/")) &&
            u.getHost() != null &&
            ("https".equals(u.getScheme()) ||
              ("http".equals(u.getScheme()) &&
                Set.of("127.0.0.1", "localhost", "::1").contains(u.getHost()))),
          "Account service requires HTTPS or loopback origin"
        );
      }
    } catch (Exception invalid) {
      candidate = "";
      error = "Invalid account service origin. Local work remains available.";
    }
    origin = candidate;
    configurationError = error;
  }

  synchronized JsonNode dispatch(String name, JsonNode args) throws Exception {
    if (name.equals("account_configuration")) return Json.obj()
      .put("configured", !origin.isEmpty())
      .put("configurationError", configurationError)
      .put("serviceOrigin", origin)
      .put("signedIn", !session.isEmpty())
      .put("pendingAuthorizationUrl", authorization)
      .put(
        "notice",
        "Optional account. Local work and BYOK stay available. No automatic workspace upload or repo connection."
      );
    Json.require(
      !origin.isEmpty(),
      "Account service not configured. Local work remains available."
    );
    switch (name) {
      case "account_begin": {
        Json.require(attempt == null, "Cancel the pending sign-in before starting another");
        ObjectNode result = post(
          "/begin",
          Json.obj().put("provider", Json.text(args, "provider")),
          false
        );
        attempt = result.deepCopy();
        authorization = AccountService.required(result, "authorizationUrl");
        return Json.obj()
          .put("authorizationUrl", authorization)
          .put("serviceOrigin", origin)
          .put("expiresIn", 300)
          .put("notice", Json.text(result, "notice"));
      }
      case "account_finish": {
        Json.require(attempt != null, "No pending sign-in");
        ObjectNode result = post("/finish", attempt, false);
        if (result.path("ready").asBoolean()) {
          session = AccountService.required(result, "sessionToken");
          result.remove("sessionToken");
          attempt = null;
          authorization = "";
        }
        return result;
      }
      case "account_cancel": {
        ObjectNode old = attempt;
        attempt = null;
        authorization = "";
        if (old != null) post("/cancel", old, false);
        return Json.obj().put("cancelled", true);
      }
      case "account_repo_prepare":
        return post("/repo/prepare", args, true);
      case "account_repo_cancel":
        return post("/repo/cancel", args, true);
      case "account_repo_fetch":
        return post("/repo/fetch", args, true);
      case "account_status":
        return post("/session", Json.obj(), true);
      case "account_logout": {
        try {
          return post("/logout", Json.obj(), true);
        } finally {
          session = "";
          attempt = null;
          authorization = "";
        }
      }
      default:
        if (name.equals("account_team")) {
          String action = Json.text(args, "action");
          Json.require(
            Set.of(
              "list",
              "create",
              "read",
              "audit",
              "publish",
              "invite",
              "accept",
              "cancelInvite",
              "members",
              "changeRole",
              "remove"
            ).contains(action),
            "Unknown team action"
          );
          ObjectNode payload = ((ObjectNode) args).deepCopy();
          payload.remove("action");
          return post("/team/" + action, payload, true);
        }
        throw new IllegalArgumentException("Unknown account command");
    }
  }

  ObjectNode post(String path, JsonNode payload, boolean authenticated) throws Exception {
    if (authenticated) Json.require(
      !session.isEmpty(),
      "Sign-in required for account features, not local data"
    );
    HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(origin.replaceAll("/$", "") + path))
      .timeout(Duration.ofSeconds(20))
      .header("Content-Type", "application/json");
    if (authenticated) b.header("Authorization", "Bearer " + session);
    HttpResponse<java.io.InputStream> response = http.send(
      b.POST(HttpRequest.BodyPublishers.ofByteArray(Json.M.writeValueAsBytes(payload))).build(),
      HttpResponse.BodyHandlers.ofInputStream()
    );
    try (var stream = response.body()) {
      byte[] bytes = stream.readNBytes(AccountService.LIMIT + 1);
      Json.require(bytes.length <= AccountService.LIMIT, "Account response exceeds bound");
      if (response.statusCode() != 200) {
        if (authenticated && path.equals("/session")) session = "";
        throw new IllegalArgumentException(
          "Account service refused action. Check session/configuration;local data unchanged. Nothing retried."
        );
      }
      JsonNode value = Json.M.readTree(bytes);
      Json.require(value != null && value.isObject(), "Invalid account response");
      return (ObjectNode) value;
    }
  }

  synchronized void clear() {
    session = "";
    attempt = null;
    authorization = "";
  }
}
