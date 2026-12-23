package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Offline check of raw editor data, not an expanded on-wire contract. */
final class OpenApiRequest {

  static ObjectNode check(
    String text,
    String path,
    String method,
    JsonNode request
  ) throws Exception {
    Json.validateRequest(request);
    Json.require(
      Json.text(request, "protocol").equals("http"),
      "Request contracts support HTTP editor data only"
    );
    Json.require(
      method.matches("(?i)get|post|put|patch|delete|head|options") &&
        Json.text(request, "method").equalsIgnoreCase(method),
      "Selected method does not match editor"
    );
    JsonNode spec = OpenApiContract.spec(text);
    Json.require(spec.path("paths").has(path), "Operation path missing");
    JsonNode item = OpenApiContract.ref(spec, spec.path("paths").get(path)),
      operation = OpenApiContract.ref(spec, item.path(method.toLowerCase(Locale.ROOT)));
    Json.require(operation.isObject(), "Operation missing");
    ObjectNode report = Json.obj()
      .put("kind", "offline-openapi-editor-request-v1")
      .put("operation", method.toUpperCase(Locale.ROOT) + " " + path)
      .put("requestId", Json.text(request, "id"))
      .put(
        "note",
        "OpenAPI3.0 body direct property readOnly/writeOnly required subset is request-directional;composition direction incomplete,present fields still checked. Generic/3.1 annotations unchanged. Raw editor subset only,not expanded wire data or endpoint assurance. No parameter/body values included; schema keys and paths may be private. URL path mapping,security,cookies,content-type and expansion not checked. Secrets/templates/unsupported serialization are incomplete. Query form primitive arrays use repeated enabled rows with explode=true/default;nonexploded arrays,nested objects and wire encoding not evaluated."
      );
    ArrayNode checks = Json.arr();
    report.set("checks", checks);
    Map<String, JsonNode> parameters = new LinkedHashMap<>();
    for (JsonNode list : List.of(item.path("parameters"), operation.path("parameters"))) {
      Json.require(
        list.isMissingNode() || (list.isArray() && list.size() <= 200),
        "Parameter bound200"
      );
      for (JsonNode p : list) {
        JsonNode param = OpenApiContract.ref(spec, p);
        String key = Json.text(param, "in") + ":" + Json.text(param, "name");
        parameters.put(key, param);
      }
    }
    Json.require(parameters.size() <= 200, "Parameter bound200");
    boolean incomplete = false,
      violated = false;
    String url = Json.text(request, "url");
    boolean urlUnresolved = url.contains("{{");
    java.net.URI uri = null;
    try {
      uri = Json.url(url, false);
    } catch (Exception e) {
      urlUnresolved = true;
    }
    for (JsonNode param : parameters.values()) {
      String location = Json.text(param, "in"),
        name = Json.text(param, "name");
      ObjectNode row = Json.obj().put("location", location).put("name", name);
      checks.add(row);
      if (
        !Set.of("query", "header").contains(location) ||
        param.has("content") ||
        (param.has("style") &&
          !Json.text(param, "style").equals(location.equals("header") ? "simple" : "form")) ||
        (param.has("explode") && !param.path("explode").isBoolean()) ||
        param.path("allowReserved").asBoolean()
      ) {
        row.put("state", "incomplete").put("code", "unsupported-parameter-serialization");
        incomplete = true;
        continue;
      }
      List<JsonNode> values = new ArrayList<>();
      for (JsonNode p : request.path(location.equals("header") ? "headers" : "params"))
        if (
          p.path("enabled").asBoolean() &&
          (location.equals("header")
            ? Json.text(p, "key").equalsIgnoreCase(name)
            : Json.text(p, "key").equals(name))
        ) values.add(p);
      if (
        location.equals("query") && (urlUnresolved || (uri != null && uri.getRawQuery() != null))
      ) {
        row.put("state", "incomplete").put("code", "URL-query-or-template-not-expanded");
        incomplete = true;
        continue;
      }
      if (values.isEmpty()) {
        boolean required = param.path("required").asBoolean();
        row.put("state", required ? "violated" : "absent-optional");
        violated |= required;
        continue;
      }
      if (
        values.size() > 1000 ||
        values
          .stream()
          .anyMatch(v -> v.path("secret").asBoolean() || Json.text(v, "value").contains("{{")) ||
        Json.sensitive(name)
      ) {
        row.put("state", "incomplete").put("code", "secret-template-or-repeated-value");
        incomplete = true;
        continue;
      }
      JsonNode schema = OpenApiContract.ref(spec, param.path("schema")),
        data;
      String value = Json.text(values.get(0), "value");
      try {
        if (Json.text(schema, "type").equals("array")) {
          if (
            !location.equals("query") ||
            (param.has("explode") && !param.path("explode").asBoolean()) ||
            !schema.has("items") ||
            schema.has("prefixItems")
          ) throw new OpenApiHeaderValue.Unsupported();
          JsonNode itemSchema = OpenApiContract.ref(spec, schema.path("items"));
          ArrayNode array = Json.arr();
          for (JsonNode v : values)
            array.add(OpenApiHeaderValue.primitive(itemSchema, Json.text(v, "value")));
          data = array;
          row.put("serialization", "query-form-exploded-editor-rows");
        } else {
          if (values.size() != 1) throw new OpenApiHeaderValue.Unsupported();
          data = OpenApiHeaderValue.primitive(schema, value);
        }
      } catch (OpenApiHeaderValue.Unsupported unsupported) {
        row.put("state", "incomplete").put("code", "unsupported-schema-or-serialization");
        incomplete = true;
        continue;
      } catch (Exception error) {
        row.put("state", "violated").put("code", "invalid-primitive");
        violated = true;
        continue;
      }
      if (data == null) {
        row.put("state", "incomplete").put("code", "unsupported-schema-type");
        incomplete = true;
        continue;
      }
      JsonNode checked = SchemaCheck.check(schema, data, spec);
      row.put("state", Json.text(checked, "state"));
      row.set("result", checked);
      violated |= Json.text(checked, "state").equals("violated");
      incomplete |= Json.text(checked, "state").equals("incomplete");
    }
    JsonNode bodyDef = OpenApiContract.ref(spec, operation.path("requestBody"));
    if (bodyDef.isObject()) {
      ObjectNode row = Json.obj().put("location", "body");
      checks.add(row);
      String body = Json.text(request, "body");
      JsonNode schema = bodyDef.at("/content/application~1json/schema");
      if (
        !Set.of("", "raw").contains(Json.text(request, "bodyMode")) ||
        request.path("jsonComments").asBoolean() ||
        request.path("upload").isObject() ||
        body.contains("{{") ||
        schema.isMissingNode()
      ) {
        row.put("state", "incomplete").put("code", "raw-JSON-only-no-template");
        incomplete = true;
      } else if (body.isBlank()) {
        boolean required = bodyDef.path("required").asBoolean();
        row.put("state", required ? "violated" : "absent-optional");
        violated |= required;
      } else try {
        JsonNode checked = SchemaCheck.check(
          OpenApiDirection.project(schema, spec, false),
          SchemaCheck.parse(body),
          spec
        );
        row.put("state", Json.text(checked, "state"));
        row.set("result", checked);
        violated |= Json.text(checked, "state").equals("violated");
        incomplete |= Json.text(checked, "state").equals("incomplete");
      } catch (Exception error) {
        row.put("state", "violated").put("code", "invalid-JSON-body");
        violated = true;
      }
    }
    return report.put(
      "state",
      violated ? "violated" : incomplete || checks.isEmpty() ? "incomplete" : "passed"
    );
  }
}
