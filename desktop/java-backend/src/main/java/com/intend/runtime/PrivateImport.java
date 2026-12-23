package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.URI;
import java.util.*;

/** Exact one-use session-bound private collection download. Never inherits normal request auth/cookies. */
final class PrivateImport {

  final java.util.concurrent.atomic.AtomicBoolean busy =
    new java.util.concurrent.atomic.AtomicBoolean();
  final Engine owner;
  String ticket, credential;
  String sessionCredential = "";
  JsonNode source;
  long expires;

  PrivateImport(Engine e) {
    owner = e;
  }

  static ObjectNode validate(JsonNode input) {
    Json.fields(input, Set.of("url", "kind", "username", "header"), "private import");
    String url = Json.text(input, "url"),
      kind = Json.text(input, "kind"),
      user = Json.text(input, "username"),
      header = Json.text(input, "header");
    URI uri = Json.url(url, false);
    Json.require(
      uri.getScheme().equals("https") ||
        Set.of("localhost", "127.0.0.1", "[::1]").contains(uri.getHost()),
      "Private import requires HTTPS;HTTP allowed only for localhost fixture"
    );
    Json.require(
      Set.of("none", "bearer", "basic", "apiKey").contains(kind),
      "Choose none,bearer,basic or API-key header"
    );
    Json.require(user.length() <= 500 && !user.contains(":"), "Basic username bound500,no colon");
    Json.require(kind.equals("basic") || user.isEmpty(), "Username only for basic authentication");
    if (kind.equals("apiKey")) Json.require(
      header.matches("[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}") &&
        !Set.of(
          "host",
          "content-length",
          "connection",
          "expect",
          "upgrade",
          "cookie",
          "proxy-authorization",
          "accept"
        ).contains(header.toLowerCase(Locale.ROOT)),
      "Choose ordinary API-key header,not routing/cookie/proxy header"
    );
    else Json.require(header.isEmpty(), "Custom header only for API key");
    return ((ObjectNode) input).deepCopy();
  }

  synchronized ObjectNode prepare(JsonNode input) {
    Json.require(!busy.get(), "Wait for active collection download");
    ticket = null;
    credential = null;
    source = validate(input);
    String kind = Json.text(source, "kind"),
      secret = sessionCredential;
    if (!kind.equals("none")) Json.require(
      !secret.isEmpty() &&
        secret.length() <= 16384 &&
        !secret.contains("\r") &&
        !secret.contains("\n"),
      "Enter session import credential,maximum16KB,no header line breaks"
    );
    credential = kind.equals("none") ? "" : secret;
    ticket = UUID.randomUUID().toString();
    expires = System.currentTimeMillis() + 120000;
    return Json.obj()
      .put("ticket", ticket)
      .put("expiresAt", expires)
      .put("maximumRequests", 1)
      .put("credentialUsed", !kind.equals("none"))
      .put(
        "notice",
        "One GET to this exact URL with selected session credential only,no redirects/cookies/auth retries. URL/query and response may be private. Download held in memory for separate import review;never auto-applied or sent to AI.20MB UTF-8,20second headers and separate20second body bounds. No private Git import or browser sign-in."
      )
      .set("source", source.deepCopy());
  }

  synchronized Download consume(String token, JsonNode input) {
    String current = ticket;
    ticket = null;
    JsonNode valid = validate(input);
    Json.require(
      current != null &&
        current.equals(token) &&
        expires > System.currentTimeMillis() &&
        source.equals(valid),
      "Review private import again;source changed,ticket used or expired"
    );
    String secret = credential;
    credential = null;
    String kind = Json.text(valid, "kind");
    Json.require(
      kind.equals("none") || Objects.equals(secret, sessionCredential),
      "Import session credential changed;review again"
    );
    Json.require(busy.compareAndSet(false, true), "Collection download already active");
    return new Download(
      this,
      Json.text(valid, "url"),
      kind,
      Json.text(valid, "username"),
      Json.text(valid, "header"),
      secret
    );
  }

  record Download(
    PrivateImport importer,
    String url,
    String kind,
    String username,
    String header,
    String secret
  ) {
    ObjectNode fetch() throws Exception {
      String key = "",
        value = "";
      switch (kind) {
        case "bearer" -> {
          key = "Authorization";
          value = "Bearer " + secret;
        }
        case "basic" -> {
          key = "Authorization";
          value =
            "Basic " +
            Base64.getEncoder().encodeToString(
              (username + ":" + secret).getBytes(java.nio.charset.StandardCharsets.UTF_8)
            );
        }
        case "apiKey" -> {
          key = header;
          value = secret;
        }
      }
      try {
        return RemoteImport.fetchAuthorized(url, key, value);
      } catch (Exception failure) {
        throw new IllegalArgumentException(
          "Private collection download failed. Requires HTTP200 without redirects,valid UTF-8 and bounded response. Verify exact source/authentication;no automatic retry or import apply."
        );
      } finally {
        importer.busy.set(false);
      }
    }
  }

  synchronized void decline() {
    ticket = null;
    credential = null;
    source = null;
  }

  synchronized void setCredential(String value) {
    Json.require(
      value.length() <= 16384 && !value.contains("\r") && !value.contains("\n"),
      "Import credential bound16KB,no header line breaks"
    );
    decline();
    sessionCredential = value;
  }

  synchronized void clear() {
    decline();
    sessionCredential = "";
  }
}
