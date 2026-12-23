package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** OpenAPI simple-style response header decoding only. Does not split repeated field lines or quoted CSV. */
final class OpenApiHeaderValue {

  static final class Unsupported extends IllegalArgumentException {}

  static JsonNode primitive(JsonNode schema, String value) {
    return switch (Json.text(schema, "type")) {
      case "string" -> Json.M.getNodeFactory().textNode(value);
      case "integer", "number" -> {
        boolean integer = Json.text(schema, "type").equals("integer");
        Json.require(
          value.matches(
            integer ? "-?(0|[1-9][0-9]*)" : "-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?"
          ),
          "Invalid primitive"
        );
        try {
          yield SchemaCheck.parse(value);
        } catch (Exception e) {
          throw new IllegalArgumentException("Invalid primitive");
        }
      }
      case "boolean" -> {
        Json.require(value.equals("true") || value.equals("false"), "Invalid primitive");
        yield Json.M.getNodeFactory().booleanNode(value.equals("true"));
      }
      default -> throw new Unsupported();
    };
  }

  static JsonNode decode(JsonNode root, JsonNode schema, String value, boolean explode) {
    String type = Json.text(schema, "type");
    if (!Set.of("array", "object").contains(type)) return primitive(schema, value);
    // Ambiguous HTTP quoted comma values are deliberately not treated as a CSV dialect.
    if (
      value.indexOf('"') >= 0 ||
      value.indexOf('\\') >= 0 ||
      value.indexOf('\r') >= 0 ||
      value.indexOf('\n') >= 0
    ) throw new Unsupported();
    String[] parts = value.isEmpty() ? new String[0] : value.split(",", -1);
    if (parts.length > 1000) throw new Unsupported();
    if (type.equals("array")) {
      if (!schema.has("items") || schema.has("prefixItems")) throw new Unsupported();
      JsonNode item = OpenApiContract.ref(root, schema.path("items"));
      if (
        !Set.of("string", "integer", "number", "boolean").contains(Json.text(item, "type"))
      ) throw new Unsupported();
      ArrayNode array = Json.arr();
      for (String part : parts) array.add(primitive(item, part.trim()));
      return array;
    }
    ObjectNode object = Json.obj();
    if (!explode && parts.length % 2 != 0) throw new IllegalArgumentException("Odd object fields");
    for (int i = 0; i < parts.length; ) {
      String key, raw;
      if (explode) {
        String part = parts[i++].trim();
        int split = part.indexOf('=');
        if (split < 1) throw new IllegalArgumentException("Missing object separator");
        key = part.substring(0, split).trim();
        raw = part.substring(split + 1).trim();
      } else {
        key = parts[i++].trim();
        raw = parts[i++].trim();
      }
      Json.require(
        !key.isEmpty() && key.length() <= 200 && !object.has(key),
        "Invalid or duplicate property"
      );
      JsonNode property = schema.path("properties").path(key);
      if (property.isMissingNode()) {
        property = schema.path("additionalProperties");
        if (property.isBoolean() && !property.asBoolean()) {
          object.put(key, raw);
          continue;
        }
        if (!property.isObject()) throw new Unsupported();
      }
      object.set(key, primitive(OpenApiContract.ref(root, property), raw));
    }
    return object;
  }
}
