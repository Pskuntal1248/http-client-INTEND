package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Conservative schema-change locations, not semantic subtyping or compatibility. */
final class OpenApiSchemaRisk {

  static final Set<String> ANNOTATIONS = Set.of(
    "title",
    "description",
    "default",
    "example",
    "examples",
    "externalDocs",
    "xml",
    "$id",
    "$schema",
    "$comment"
  );
  static final Set<String> SHAPES = Set.of(
    "type",
    "nullable",
    "enum",
    "const",
    "required",
    "additionalProperties",
    "minItems",
    "maxItems",
    "minLength",
    "maxLength",
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "multipleOf",
    "pattern",
    "format",
    "uniqueItems",
    "minProperties",
    "maxProperties",
    "readOnly",
    "writeOnly",
    "discriminator"
  );
  static final Set<String> CHILD = Set.of(
    "items",
    "contains",
    "additionalProperties",
    "propertyNames",
    "not",
    "if",
    "then",
    "else"
  );
  static final Set<String> MAP = Set.of("properties", "patternProperties", "dependentSchemas");
  static final Set<String> LIST = Set.of("allOf", "anyOf", "oneOf", "prefixItems");

  static final class Review {

    final JsonNode a, b;
    final ArrayNode out;
    final String op;
    int work;

    Review(JsonNode a, JsonNode b, ArrayNode out, String op) {
      this.a = a;
      this.b = b;
      this.out = out;
      this.op = op;
    }
  }

  static void compare(
    JsonNode a,
    JsonNode b,
    JsonNode old,
    JsonNode next,
    ArrayNode out,
    String op,
    String location
  ) {
    Review r = new Review(a, b, out, op);
    Set<String> codes = new TreeSet<>();
    walk(r, old, next, codes, 0, new HashSet<>());
    for (String code : codes) {
      OpenApiRisk.add(out, op, location + "-" + code);
    }
  }

  static Set<String> names(JsonNode n) {
    Set<String> out = new HashSet<>();
    n.fieldNames().forEachRemaining(out::add);
    return out;
  }

  static void walk(
    Review r,
    JsonNode old,
    JsonNode next,
    Set<String> codes,
    int depth,
    Set<String> trail
  ) {
    Json.require(
      ++r.work <= 10000 && depth <= 32,
      "Schema change review bound10000/depth32;split specs"
    );
    String pair = old.toString() + "\n" + next.toString();
    if (!trail.add(pair)) {
      codes.add("cyclic-schema-review-incomplete");
      return;
    }
    Set<String> childTrail = new HashSet<>(trail);
    if (old.has("$ref") || next.has("$ref")) {
      JsonNode x = OpenApiContract.ref(r.a, old),
        y = OpenApiContract.ref(r.b, next);
      walk(r, x, y, codes, depth + 1, childTrail);
      return;
    }
    if (!old.isObject() || !next.isObject()) {
      if (!old.equals(next)) codes.add("schema-shape-changed-review-required");
      return;
    }
    TreeSet<String> keys = new TreeSet<>();
    old.fieldNames().forEachRemaining(keys::add);
    next.fieldNames().forEachRemaining(keys::add);
    for (String k : keys) {
      Json.require(++r.work <= 10000, "Schema change review bound10000;split specs");
      if (
        ANNOTATIONS.contains(k) || k.startsWith("x-") || Set.of("$defs", "definitions").contains(k)
      ) continue;
      JsonNode x = old.path(k),
        y = next.path(k);
      if (CHILD.contains(k)) {
        walk(r, x, y, codes, depth + 1, new HashSet<>(childTrail));
        continue;
      }
      if (MAP.contains(k)) {
        if (!x.isObject() || !y.isObject()) {
          if (!x.equals(y)) codes.add("schema-properties-changed-review-required");
          continue;
        }
        TreeSet<String> names = new TreeSet<>();
        x.fieldNames().forEachRemaining(names::add);
        y.fieldNames().forEachRemaining(names::add);
        if (!names(x).equals(names(y))) codes.add("schema-properties-changed-review-required");
        for (String name : names)
          walk(r, x.path(name), y.path(name), codes, depth + 1, new HashSet<>(childTrail));
        continue;
      }
      if (LIST.contains(k)) {
        if (!x.isArray() || !y.isArray() || x.size() != y.size()) {
          if (!x.equals(y)) codes.add("schema-composition-changed-review-required");
        } else for (int i = 0; i < x.size(); i++) walk(
          r,
          x.get(i),
          y.get(i),
          codes,
          depth + 1,
          new HashSet<>(childTrail)
        );
        continue;
      }
      if (!x.equals(y)) {
        codes.add(
          SHAPES.contains(k)
            ? "schema-constraint-changed-review-required"
            : "schema-other-keyword-changed-review-incomplete"
        );
      }
    }
  }
}
