package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/** Declarative extension packs only. No executable code, filesystem, network, imports or persistent secrets. */
final class Extensions {

  static void validate(JsonNode packs) {
    Json.require(
      packs.isArray() &&
        packs.size() <= 32 &&
        packs.toString().getBytes(StandardCharsets.UTF_8).length <= 65536,
      "Extensions need an array, at most32 packs/64 KB"
    );
    Set<String> ids = new HashSet<>();
    for (JsonNode p : packs) {
      Json.fields(p, Set.of("id", "name", "tags", "authHeaders"), "extension");
      String id = Json.text(p, "id");
      Json.require(
        id.matches("[a-z][a-z0-9_]{0,31}") &&
          ids.add(id) &&
          p.path("name").isTextual() &&
          !Json.text(p, "name").isBlank() &&
          Json.text(p, "name").length() <= 100,
        "Invalid or duplicate extension ID/name"
      );
      Json.require(
        p.path("tags").isArray() &&
          p.path("tags").size() <= 32 &&
          p.path("authHeaders").isArray() &&
          p.path("authHeaders").size() <= 16,
        "Extension tag/header limit exceeded"
      );
      Set<String> names = new HashSet<>();
      for (JsonNode t : p.path("tags")) {
        Json.fields(t, Set.of("name", "kind", "input"), "extension tag");
        String name = Json.text(t, "name"),
          kind = Json.text(t, "kind");
        Json.require(
          name.matches("[a-z][a-z0-9_]{0,31}") &&
            names.add(name) &&
            Set.of("uuid", "timestamp", "sha256").contains(kind),
          "Unsupported/duplicate extension tag"
        );
        Json.require(
          !t.has("input") ||
            (t.path("input").isTextual() && Json.text(t, "input").length() <= 4096),
          "Invalid extension tag input"
        );
        Json.require(kind.equals("sha256") || !t.has("input"), "Only sha256 tags accept input");
      }
      names.clear();
      for (JsonNode h : p.path("authHeaders")) {
        Json.fields(h, Set.of("name", "value"), "extension auth header");
        String name = Json.text(h, "name").toLowerCase(Locale.ROOT),
          value = Json.text(h, "value");
        Json.require(
          h.path("name").isTextual() &&
            name.matches("[!#$%&'*+.^_`|~0-9a-z-]{1,100}") &&
            names.add(name) &&
            !Set.of(
              "host",
              "content-length",
              "connection",
              "expect",
              "upgrade",
              "cookie",
              "proxy-authorization",
              "proxy-authenticate"
            ).contains(name),
          "Invalid/forbidden extension header"
        );
        Json.require(
          h.path("value").isTextual() &&
            value.length() <= 4096 &&
            !value.contains("\r") &&
            !value.contains("\n") &&
            value.contains("{{authSecret}}"),
          "Extension auth headers require session {{authSecret}} placeholder, no CR/LF"
        );
      }
    }
  }

  static void tags(JsonNode packs, Map<String, String> vars) throws Exception {
    validate(packs);
    for (JsonNode p : packs)
      for (JsonNode tag : p.path("tags")) {
        String value = switch (Json.text(tag, "kind")) {
          case "uuid" -> UUID.randomUUID().toString();
          case "timestamp" -> Long.toString(System.currentTimeMillis() / 1000);
          default -> HexFormat.of().formatHex(
            MessageDigest.getInstance("SHA-256").digest(
              Json.interpolate(Json.text(tag, "input"), vars).getBytes(StandardCharsets.UTF_8)
            )
          );
        };
        String key = "plugin." + Json.text(p, "id") + "." + Json.text(tag, "name");
        Json.require(
          !vars.containsKey(key),
          "Extension tag collides with environment/session value"
        );
        vars.put(key, value);
      }
  }

  static void auth(
    JsonNode packs,
    String id,
    String secret,
    Map<String, String> vars,
    Map<String, String> headers
  ) {
    JsonNode selected = null;
    for (JsonNode p : packs) if (Json.text(p, "id").equals(id)) selected = p;
    Json.require(
      selected != null && !selected.path("authHeaders").isEmpty(),
      "Selected auth extension missing or has no auth headers"
    );
    Json.require(!secret.isEmpty(), "Enter extension authentication secret for this session");
    Map<String, String> inputs = new LinkedHashMap<>(vars);
    inputs.put("authSecret", secret);
    for (JsonNode row : selected.path("authHeaders")) {
      String name = Json.text(row, "name").toLowerCase(Locale.ROOT);
      Json.require(
        !headers.containsKey(name),
        "Remove explicit header conflicting with auth extension"
      );
      String value = Json.interpolate(Json.text(row, "value"), inputs);
      Json.require(
        value.length() <= 65536 && !value.contains("\r") && !value.contains("\n"),
        "Invalid/oversized extension auth output"
      );
      headers.put(name, value);
    }
  }
}
