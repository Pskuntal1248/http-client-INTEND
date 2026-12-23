package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Explicit offline header subset. Header values are not included in reports. */
final class OpenApiHeaders {

  static ObjectNode check(String text, String path, String method, JsonNode run) throws Exception {
    Json.require(
      method.matches("(?i)get|post|put|patch|delete|head|options"),
      "Invalid operation method"
    );
    Json.require(Json.text(run, "state").equals("complete"), "Choose completed response");
    JsonNode spec = OpenApiContract.spec(text);
    Json.require(spec.path("paths").has(path), "Operation path missing");
    JsonNode op = OpenApiContract.ref(
      spec,
      OpenApiContract.ref(spec, spec.path("paths").get(path)).path(method.toLowerCase(Locale.ROOT))
    );
    Json.require(op.isObject(), "Operation missing");
    JsonNode responses = OpenApiContract.ref(spec, op.path("responses"));
    String status = run.path("status").asText();
    Json.require(status.matches("[1-5][0-9]{2}"), "Invalid completed status");
    JsonNode response = responses.has(status)
      ? responses.get(status)
      : responses.has(status.charAt(0) + "XX")
        ? responses.get(status.charAt(0) + "XX")
        : responses.path("default");
    ObjectNode report = Json.obj()
      .put("kind", "offline-openapi-headers-v1")
      .put("operation", method.toUpperCase(Locale.ROOT) + " " + path)
      .put("runId", Json.text(run, "id"));
    ArrayNode results = Json.arr();
    report.set("headers", results);
    if (response.isMissingNode()) return report
      .put("state", "incomplete")
      .put("message", "No response definition for status");
    JsonNode headers = OpenApiContract.ref(spec, response).path("headers");
    Json.require(
      headers.isMissingNode() || headers.isObject(),
      "Invalid response header definitions"
    );
    boolean violated = false,
      incomplete = false;
    int count = 0;
    Set<String> names = new HashSet<>();
    var fields = headers.fields();
    while (fields.hasNext()) {
      var field = fields.next();
      Json.require(++count <= 200, "Header definitions exceed200");
      String name = field.getKey(),
        lower = name.toLowerCase(Locale.ROOT);
      Json.require(
        name.matches("[!#$%&'*+.^_`|~0-9A-Za-z-]+") && names.add(lower),
        "Invalid/ambiguous header definition"
      );
      JsonNode h = OpenApiContract.ref(spec, field.getValue());
      ObjectNode row = Json.obj().put("name", name);
      results.add(row);
      boolean unknown = false;
      var keys = h.fieldNames();
      while (keys.hasNext())
        if (
          !Set.of(
            "description",
            "required",
            "deprecated",
            "allowEmptyValue",
            "style",
            "explode",
            "schema",
            "example",
            "examples"
          ).contains(keys.next())
        ) unknown = true;
      if (
        unknown ||
        (h.has("required") && !h.path("required").isBoolean()) ||
        name.equalsIgnoreCase("Content-Type")
      ) {
        row.put("state", "incomplete").put("code", "unsupported-header-definition");
        incomplete = true;
        continue;
      }
      List<String> values = new ArrayList<>();
      for (JsonNode actual : run.path("headers"))
        if (Json.text(actual, "key").equalsIgnoreCase(name)) values.add(Json.text(actual, "value"));
      if (values.isEmpty()) {
        String state = h.path("required").asBoolean() ? "violated" : "absent-optional";
        row.put("state", state);
        if (state.equals("violated")) violated = true;
        continue;
      }
      if (
        values.size() != 1 ||
        h.has("content") ||
        !h.has("schema") ||
        (h.has("style") && !Json.text(h, "style").equals("simple")) ||
        (h.has("explode") && !h.path("explode").isBoolean())
      ) {
        row.put("state", "incomplete").put("code", "unsupported-serialization");
        incomplete = true;
        continue;
      }
      JsonNode schema = OpenApiContract.ref(spec, h.path("schema")),
        data;
      String value = values.get(0),
        type = Json.text(schema, "type");
      try {
        data = OpenApiHeaderValue.decode(spec, schema, value, h.path("explode").asBoolean());
      } catch (OpenApiHeaderValue.Unsupported unsupported) {
        row.put("state", "incomplete").put("code", "unsupported-header-type-or-serialization");
        incomplete = true;
        continue;
      } catch (Exception invalid) {
        row.put("state", "violated").put("code", "invalid-primitive");
        violated = true;
        continue;
      }
      if (data == null) {
        row.put("state", "incomplete").put("code", "unsupported-header-type");
        incomplete = true;
        continue;
      }
      ObjectNode checked = SchemaCheck.check(schema, data, spec);
      String state = Json.text(checked, "state");
      row.put("state", state);
      row.set("result", checked);
      violated |= state.equals("violated");
      incomplete |= state.equals("incomplete");
    }
    return report
      .put(
        "state",
        violated ? "violated" : incomplete || results.isEmpty() ? "incomplete" : "passed"
      )
      .put(
        "message",
        results.isEmpty()
          ? "No response header definitions"
          : "Simple primitive/array/flat-object header subset. Single field line only; no quoted comma/escape parsing,nested types or content forms. Values omitted; schema/property names can be private. Unsupported serialization is incomplete."
      );
  }
}
