package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Explicit offline response check against a user-selected OpenAPI operation. */
final class OpenApiContract {

  static JsonNode ref(JsonNode root, JsonNode node) {
    Set<String> seen = new HashSet<>();
    for (int depth = 0; node.isObject() && node.has("$ref"); depth++) {
      String ref;
      try {
        Json.require(node.path("$ref").isTextual(), "Reference must be string");
        ref = SchemaCheck.localFragment(node.path("$ref").asText());
      } catch (Exception unsupported) {
        throw new IllegalArgumentException("Unsupported or malformed local reference");
      }
      Json.require(depth < 24 && seen.add(ref), "Unsupported or cyclic local reference");
      JsonNode target = root;
      for (String raw : ref.equals("#") ? new String[0] : ref.substring(2).split("/", -1)) {
        Json.require(!raw.matches(".*~(?![01]).*"), "Invalid reference");
        String key = raw.replace("~1", "/").replace("~0", "~");
        if (target.isObject()) {
          Json.require(target.has(key), "Missing reference");
          target = target.get(key);
        } else if (target.isArray()) {
          Json.require(
            key.matches("0|[1-9][0-9]*") && key.length() <= 9,
            "Invalid array reference"
          );
          int index = Integer.parseInt(key);
          Json.require(index < target.size(), "Missing array reference");
          target = target.get(index);
        } else throw new IllegalArgumentException("Unsupported reference target");
      }
      node = target;
    }
    return node;
  }

  static JsonNode spec(String text) throws Exception {
    Json.require(
      text.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 1024 * 1024,
      "Spec exceeds1MB"
    );
    JsonNode spec = SchemaCheck.parse(text);
    Json.require(
      spec.isObject() &&
        spec.path("openapi").asText().startsWith("3.") &&
        spec.path("paths").isObject(),
      "Expected local OpenAPI3 JSON"
    );
    return spec;
  }

  static ObjectNode operations(String text) throws Exception {
    JsonNode spec = spec(text);
    ArrayNode out = Json.arr();
    var paths = spec.path("paths").fields();
    while (paths.hasNext()) {
      var path = paths.next();
      JsonNode item = ref(spec, path.getValue());
      for (String method : List.of("get", "post", "put", "patch", "delete", "head", "options"))
        if (item.has(method)) {
          Json.require(out.size() < 1000, "Spec exceeds1000operations");
          out.add(
            Json.obj()
              .put("path", path.getKey())
              .put("method", method)
              .put("label", method.toUpperCase() + " " + path.getKey())
          );
        }
    }
    return Json.obj().set("operations", out);
  }

  static JsonNode rewrite(JsonNode node) {
    if (node.isObject()) {
      ObjectNode out = Json.obj();
      node
        .fields()
        .forEachRemaining(e ->
          out.set(
            e.getKey(),
            e.getKey().equals("$ref") && e.getValue().isTextual()
              ? rewriteReference(e.getValue())
              : rewrite(e.getValue())
          )
        );
      return out;
    }
    if (node.isArray()) {
      ArrayNode out = Json.arr();
      node.forEach(n -> out.add(rewrite(n)));
      return out;
    }
    return node.deepCopy();
  }

  static JsonNode rewriteReference(JsonNode value) {
    try {
      String ref = SchemaCheck.localFragment(value.asText());
      String pointer = ref.equals("#") ? "" : ref.substring(1);
      String encoded = new java.net.URI(null, null, pointer, null).toASCIIString();
      return Json.M.getNodeFactory().textNode("#/$defs/contractRoot" + encoded);
    } catch (Exception unsupported) {
      return value.deepCopy();
    }
  }

  static ObjectNode check(String text, String path, String method, JsonNode run) throws Exception {
    Json.require(
      path.length() <= 4096 && method.matches("(?i)get|post|put|patch|delete|head|options"),
      "Invalid operation selector"
    );
    JsonNode spec = spec(text);
    Json.require(run.path("state").asText().equals("complete"), "Choose a completed response");
    Json.require(spec.path("paths").has(path), "Operation path missing");
    JsonNode operation = ref(
      spec,
      ref(spec, spec.path("paths").get(path)).path(method.toLowerCase(Locale.ROOT))
    );
    Json.require(operation.isObject(), "Operation missing");
    JsonNode responses = ref(spec, operation.path("responses"));
    String status = run.path("status").asText(),
      range = status.charAt(0) + "XX";
    JsonNode response = responses.has(status)
      ? responses.get(status)
      : responses.has(range)
        ? responses.get(range)
        : responses.path("default");
    ObjectNode report = Json.obj()
      .put("kind", "offline-openapi-response-v1")
      .put("operation", method.toUpperCase(Locale.ROOT) + " " + path)
      .put("status", run.path("status").asInt())
      .put("runId", run.path("id").asText());
    if (response.isMissingNode()) {
      return report
        .put("state", "incomplete")
        .put("message", "No response definition for actual status");
    }
    response = ref(spec, response);
    JsonNode content = response.path("content");
    String media = "";
    int mediaRows = 0;
    for (JsonNode h : run.path("headers"))
      if (h.path("key").asText().equalsIgnoreCase("content-type")) {
        if (++mediaRows > 100) return report
          .put("state", "incomplete")
          .put("message", "Content-Type row bound100");
        String value = h.path("value").asText();
        if (value.length() > 8192) return report
          .put("state", "incomplete")
          .put("message", "Content-Type value bound8192");
        String base = value.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        if (
          !base.matches("[!#$%&'*+.^_`|~0-9a-z-]+/[!#$%&'*+.^_`|~0-9a-z-]+") || base.contains("*")
        ) return report
          .put("state", "incomplete")
          .put("message", "Missing or unsupported response media type syntax");
        if (!media.isEmpty() && !media.equals(base)) return report
          .put("state", "incomplete")
          .put("message", "Conflicting response Content-Type values");
        media = base;
      }
    if (media.isEmpty()) return report
      .put("state", "incomplete")
      .put("message", "No response Content-Type observed;no media schema guessed");
    JsonNode selected = null;
    String selectedMedia = "";
    int score = -1,
      winners = 0;
    var entries = content.fields();
    int mediaKeys = 0;
    while (entries.hasNext()) {
      var e = entries.next();
      if (++mediaKeys > 1000) return report
        .put("state", "incomplete")
        .put("message", "Response media map bound1000");
      String type = e.getKey().toLowerCase(Locale.ROOT);
      if (
        type.length() > 512 ||
        !type.matches("(?:[!#$%&'+.^_`|~0-9a-z-]+/(?:[!#$%&'+.^_`|~0-9a-z-]+|\\*)|\\*/\\*)")
      ) return report
        .put("state", "incomplete")
        .put("message", "Response media key outside supported exact/type-wildcard subset");
      int rank = type.equals(media)
        ? 3
        : type.equals(media.split("/", 2)[0] + "/*")
          ? 2
          : type.equals("*/*")
            ? 1
            : -1;
      if (rank > score) {
        score = rank;
        selected = e.getValue();
        selectedMedia = e.getKey();
        winners = 1;
      } else if (rank >= 0 && rank == score) winners++;
    }
    if (winners > 1) return report
      .put("state", "incomplete")
      .put("message", "Ambiguous most-specific matching media types");
    report
      .put("selectedMedia", selectedMedia)
      .put(
        "mediaNote",
        "Exact type/subtype outranks type/* then */*. Case-insensitive names,parameters not interpreted. Same normalized repeated Content-Type allowed;conflicting/malformed/missing values incomplete. No sniffing or on-wire type guarantee."
      );
    if (selected == null || !selected.has("schema")) return report
      .put("state", "incomplete")
      .put("message", "No selected response-body schema");
    JsonNode schema;
    try {
      schema = OpenApiDirection.project(selected.get("schema"), spec, true);
    } catch (Exception error) {
      return report
        .put("state", "incomplete")
        .put("message", "Directional schema projection unsupported or bounded");
    }
    report.put(
      "directionNote",
      "OpenAPI3.0 direct property readOnly/writeOnly required subset projected for response,including local refs. Composition direction incomplete. Present fields still checked;no SHOULD-NOT presence rejection. Generic/3.1 annotations not directionally rewritten."
    );
    report.put("media", media);
    ObjectNode standalone = Json.obj();
    standalone.set("allOf", Json.arr().add(rewrite(schema)));
    standalone.set("$defs", Json.obj().set("contractRoot", rewrite(spec)));
    String draft = standalone.toString();
    if (draft.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 65536) report.set(
      "assertionDraft",
      Json.obj().put("target", "body").put("operator", "schema").put("expected", draft)
    );
    else report.put("draftNote", "Schema bundle exceeds64KB. Assertion draft unavailable.");
    try {
      ObjectNode result = SchemaCheck.check(
        schema,
        SchemaCheck.parse(run.path("body").asText()),
        spec
      );
      report.put("state", result.path("state").asText());
      report.set("result", result);
    } catch (Exception e) {
      report.put("state", "incomplete").put("message", "Received body is not supported JSON");
    }
    return report;
  }
}
