package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import java.util.*;

final class WorkspacePacks {

  static void validate(JsonNode packs) {
    Json.require(
      packs.isArray() &&
        packs.size() <= 30 &&
        packs.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 262144,
      "Workspace packs bound30/256KB"
    );
    Set<String> names = new HashSet<>();
    for (JsonNode p : packs) {
      Json.fields(p, Set.of("version", "name", "assertions"), "workspace pack");
      String name = Json.text(p, "name");
      Json.require(
        p.path("version").isIntegralNumber() &&
          p.path("version").asInt() == 1 &&
          p.path("name").isTextual() &&
          !name.isBlank() &&
          name.length() <= 100 &&
          names.add(name) &&
          p.path("assertions").isArray() &&
          p.path("assertions").size() > 0 &&
          p.path("assertions").size() <= 100 &&
          p.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 65536,
        "Invalid workspace pack"
      );
      for (JsonNode a : p.path("assertions")) {
        Json.fields(a, Set.of("target", "operator", "expected"), "pack assertion");
        String target = Json.text(a, "target"),
          op = Json.text(a, "operator");
        Json.require(
          a.path("target").isTextual() &&
            !target.isEmpty() &&
            target.length() <= 512 &&
            a.path("operator").isTextual() &&
            Set.of("equals", "contains", "exists", "lessThan", "schema", "jsonpathEquals").contains(
              op
            ) &&
            a.path("expected").isTextual(),
          "Unsupported pack assertion"
        );
        try {
          if (op.equals("schema")) {
            JsonNode schema = SchemaCheck.parse(Json.text(a, "expected"));
            Json.require(
              schema.isObject() || schema.isBoolean(),
              "Pack schema must be object/boolean"
            );
          }
          if (op.equals("jsonpathEquals")) Json.require(
            target.startsWith("$") && SchemaCheck.parse(Json.text(a, "expected")).isArray(),
            "Pack JSONPath needs ordered array"
          );
        } catch (Exception error) {
          throw new IllegalArgumentException("Invalid pack expected JSON");
        }
      }
    }
  }
}
