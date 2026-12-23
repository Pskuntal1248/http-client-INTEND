package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** OpenAPI3.0 directional required subset,not generic JSON Schema behavior. */
final class OpenApiDirection {

  final JsonNode root;
  final boolean response;
  int work;

  OpenApiDirection(JsonNode root, boolean response) {
    this.root = root;
    this.response = response;
  }

  static JsonNode project(JsonNode schema, JsonNode root, boolean response) {
    if (!root.path("openapi").asText().startsWith("3.0.")) return schema;
    try {
      return new OpenApiDirection(root, response).walk(schema, 0, new HashSet<>());
    } catch (Exception error) {
      return Json.obj().put("x-intend-direction-incomplete", true);
    }
  }

  JsonNode walk(JsonNode schema, int depth, Set<String> refs) {
    Json.require(++work <= 10000 && depth <= 32, "Directional schema bound");
    if (!schema.isObject()) return schema.deepCopy();
    if (schema.has("$ref")) {
      String ref = schema.path("$ref").asText();
      Json.require(
        ref.startsWith("#/") && refs.add(ref),
        "Directional local reference cycle/unsupported"
      );
      JsonNode target = OpenApiContract.ref(root, schema);
      return walk(target, depth + 1, new HashSet<>(refs));
    }
    ObjectNode out = schema.deepCopy();
    if (
      (schema.has("readOnly") && !schema.path("readOnly").isBoolean()) ||
      (schema.has("writeOnly") && !schema.path("writeOnly").isBoolean()) ||
      (schema.path("readOnly").asBoolean() && schema.path("writeOnly").asBoolean())
    ) out.put("x-intend-direction-incomplete", true);
    JsonNode properties = schema.path("properties");
    if (properties.isObject()) {
      ObjectNode projected = Json.obj();
      var fields = properties.fields();
      while (fields.hasNext()) {
        var e = fields.next();
        projected.set(e.getKey(), walk(e.getValue(), depth + 1, new HashSet<>(refs)));
      }
      out.set("properties", projected);
      if (schema.path("required").isArray()) {
        ArrayNode required = Json.arr();
        for (JsonNode name : schema.path("required")) {
          if (!name.isTextual()) {
            required.add(name);
            continue;
          }
          JsonNode property = projected.path(name.asText());
          boolean read = property.path("readOnly").asBoolean(),
            write = property.path("writeOnly").asBoolean();
          if (property.has("x-intend-direction-incomplete")) {
            out.put("x-intend-direction-incomplete", true);
            continue;
          }
          if (read && write) {
            out.put("x-intend-direction-incomplete", true);
            continue;
          }
          if (
            (property.has("readOnly") && !property.path("readOnly").isBoolean()) ||
            (property.has("writeOnly") && !property.path("writeOnly").isBoolean())
          ) {
            out.put("x-intend-direction-incomplete", true);
            continue;
          }
          if (!(response ? write : read)) required.add(name);
        }
        out.set("required", required);
      }
    }
    for (String key : List.of("items", "additionalProperties", "not", "contains", "propertyNames"))
      if (schema.has(key)) out.set(key, walk(schema.get(key), depth + 1, new HashSet<>(refs)));
    for (String key : List.of("allOf", "anyOf", "oneOf"))
      if (schema.path(key).isArray()) {
        ArrayNode branches = Json.arr();
        for (JsonNode child : schema.path(key))
          branches.add(walk(child, depth + 1, new HashSet<>(refs)));
        out.set(key, branches);
        if (hasDirection(branches, 0)) out.put("x-intend-direction-incomplete", true);
      }
    return out;
  }

  boolean hasDirection(JsonNode node, int depth) {
    Json.require(++work <= 10000 && depth <= 32, "Directional schema bound");
    if (node.isObject()) {
      if (node.path("readOnly").asBoolean() || node.path("writeOnly").asBoolean()) return true;
      var fields = node.fields();
      while (fields.hasNext()) if (hasDirection(fields.next().getValue(), depth + 1)) return true;
    } else if (node.isArray()) for (JsonNode child : node)
      if (hasDirection(child, depth + 1)) return true;
    return false;
  }
}
