package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.*;
import java.util.*;

/** Literal exact raw URL path to selected OpenAPI path,not servers/base-prefix/wire assurance. */
final class OpenApiPath {

  static String segment(String raw) {
    Json.require(
      raw.length() <= 1024 && !raw.matches("(?i).*%(2f|5c|00).*"),
      "Encoded slash/backslash/NUL unsupported"
    );
    String decoded = URLDecoder.decode(
      raw.replace("+", "%2B"),
      java.nio.charset.StandardCharsets.UTF_8
    );
    Json.require(
      !decoded.contains("\ufffd") &&
        decoded.chars().noneMatch(c -> c < 32 || c == 127 || c == '\\') &&
        !Set.of(".", "..").contains(decoded),
      "Ambiguous/nonUTF8/control/dot path unsupported"
    );
    return decoded;
  }

  static JsonNode check(
    String text,
    String path,
    String method,
    JsonNode request
  ) throws Exception {
    Json.validateRequest(request);
    Json.require(
      Json.text(request, "protocol").equals("http") &&
        Json.text(request, "method").equalsIgnoreCase(method),
      "HTTP matching method required"
    );
    JsonNode spec = OpenApiContract.spec(text),
      item = OpenApiContract.ref(spec, spec.path("paths").path(path)),
      op = OpenApiContract.ref(spec, item.path(method.toLowerCase(Locale.ROOT)));
    Json.require(op.isObject(), "Selected operation missing");
    ObjectNode report = Json.obj()
      .put("kind", "offline-selected-path-check-v1")
      .put(
        "note",
        "Selected operation vs literal raw editor URL path only. Exact path,no servers/base-prefix resolution,templates,security,cookies or expanded-wire assurance. Property names may be private;parameter values omitted."
      );
    ArrayNode rows = Json.arr();
    report.set("checks", rows);
    String url = Json.text(request, "url");
    if (url.contains("{{")) return report
      .put("state", "incomplete")
      .put("code", "URL-template-not-expanded");
    URI uri = Json.url(url, false);
    String[] actual = uri.getRawPath().split("/", -1),
      template = path.split("/", -1);
    if (actual.length != template.length) return report
      .put("state", "violated")
      .put("code", "exact-path-segment-count-differs");
    Map<String, String> values = new LinkedHashMap<>(),
      rawValues = new LinkedHashMap<>();
    Set<String> placeholders = new HashSet<>();
    try {
      for (int i = 0; i < template.length; i++) {
        String t = template[i],
          a = segment(actual[i]);
        if (t.matches("\\{[^{}]+}")) {
          String name = t.substring(1, t.length() - 1);
          Json.require(placeholders.add(name), "Repeated placeholder unsupported");
          if (a.isEmpty()) return report
            .put("state", "violated")
            .put("code", "empty-path-parameter");
          values.put(name, a);
          rawValues.put(name, actual[i]);
        } else {
          Json.require(
            !t.contains("{") && !t.contains("}"),
            "Partial-segment placeholders unsupported"
          );
          if (!segment(t).equals(a)) return report
            .put("state", "violated")
            .put("code", "static-path-segment-differs");
        }
      }
    } catch (Exception error) {
      return report.put("state", "incomplete").put("code", "path-encoding-or-template-unsupported");
    }
    Map<String, JsonNode> params = new LinkedHashMap<>();
    for (JsonNode list : List.of(item.path("parameters"), op.path("parameters"))) {
      Json.require(
        list.isMissingNode() || (list.isArray() && list.size() <= 200),
        "Parameter bound200"
      );
      for (JsonNode p : list) {
        JsonNode param = OpenApiContract.ref(spec, p);
        if (Json.text(param, "in").equals("path")) params.put(Json.text(param, "name"), param);
      }
    }
    boolean incomplete = false,
      violated = false;
    for (String name : placeholders) {
      ObjectNode row = Json.obj().put("name", name);
      rows.add(row);
      JsonNode param = params.get(name);
      if (
        param == null ||
        !param.path("required").asBoolean() ||
        param.has("content") ||
        (param.has("style") &&
          !Set.of("simple", "label", "matrix").contains(Json.text(param, "style"))) ||
        (param.has("explode") && !param.path("explode").isBoolean()) ||
        Json.sensitive(name)
      ) {
        row
          .put("state", "incomplete")
          .put("code", "missing-definition-required-or-unsupported-sensitive-serialization");
        incomplete = true;
        continue;
      }
      String rawValue = rawValues.get(name);
      boolean label = Json.text(param, "style").equals("label"),
        explode = param.path("explode").asBoolean();
      if (label && !rawValue.startsWith(".")) {
        row.put("state", "violated").put("code", "label-prefix-missing");
        violated = true;
        continue;
      }
      if (label) rawValue = rawValue.substring(1);
      String value;
      try {
        value = segment(rawValue);
      } catch (Exception error) {
        row.put("state", "incomplete").put("code", "path-label-encoding-unsupported");
        incomplete = true;
        continue;
      }
      String delimiter = label && explode ? "." : ",";
      JsonNode schema = OpenApiContract.ref(spec, param.path("schema")),
        data;
      try {
        if (Json.text(param, "style").equals("matrix")) data = matrix(
          spec,
          schema,
          rawValues.get(name),
          name,
          explode
        );
        else if (Json.text(schema, "type").equals("array")) {
          JsonNode itemSchema = OpenApiContract.ref(spec, schema.path("items"));
          if (
            !Set.of("string", "number", "integer", "boolean").contains(
              Json.text(itemSchema, "type")
            )
          ) {
            row.put("state", "incomplete").put("code", "unsupported-path-array-item-schema");
            incomplete = true;
            continue;
          }
          String[] parts = rawValue.split(java.util.regex.Pattern.quote(delimiter), -1);
          if (parts.length > 200) {
            row.put("state", "incomplete").put("code", "path-array-bound200");
            incomplete = true;
            continue;
          }
          ArrayNode array = Json.arr();
          for (String part : parts) array.add(primitive(itemSchema, segment(part)));
          data = array;
        } else if (Json.text(schema, "type").equals("object")) data = object(
          spec,
          schema,
          rawValue,
          explode,
          delimiter
        );
        else data = primitive(schema, value);
      } catch (Unsupported unsupported) {
        row.put("state", "incomplete").put("code", "unsupported-path-object-shape-or-bound");
        incomplete = true;
        continue;
      } catch (Exception error) {
        row.put("state", "violated").put("code", "invalid-path-primitive");
        violated = true;
        continue;
      }
      if (data == null) {
        row.put("state", "incomplete").put("code", "unsupported-path-schema");
        incomplete = true;
        continue;
      }
      JsonNode checked = SchemaCheck.check(schema, data, spec);
      row.put("state", Json.text(checked, "state"));
      row.set("result", checked);
      incomplete |= Json.text(checked, "state").equals("incomplete");
      violated |= Json.text(checked, "state").equals("violated");
    }
    if (!placeholders.equals(params.keySet())) incomplete = true;
    return report
      .put("state", violated ? "violated" : incomplete ? "incomplete" : "passed")
      .put("code", "selected-literal-path-subset-only");
  }

  static JsonNode matrix(
    JsonNode root,
    JsonNode schema,
    String raw,
    String name,
    boolean explode
  ) throws Exception {
    Json.require(raw.startsWith(";"), "Matrix prefix required");
    String type = Json.text(schema, "type");
    if (type.equals("object") && explode) return object(root, schema, raw.substring(1), true, ";");
    if (type.equals("array") && explode) {
      String[] pairs = raw.substring(1).split(";", -1);
      if (pairs.length > 200) throw new Unsupported();
      JsonNode item = OpenApiContract.ref(root, schema.path("items"));
      if (
        !Set.of("string", "number", "integer", "boolean").contains(Json.text(item, "type"))
      ) throw new Unsupported();
      ArrayNode array = Json.arr();
      for (String pair : pairs) {
        int split = pair.indexOf('=');
        Json.require(
          split >= 1 && segment(pair.substring(0, split)).equals(name),
          "Matrix array parameter name/separator mismatch"
        );
        array.add(primitive(item, segment(pair.substring(split + 1))));
      }
      return array;
    }
    String pair = raw.substring(1);
    Json.require(!pair.contains(";"), "Unexpected matrix field");
    int split = pair.indexOf('=');
    Json.require(
      split >= 1 && segment(pair.substring(0, split)).equals(name),
      "Matrix parameter name/separator mismatch"
    );
    String value = pair.substring(split + 1);
    if (type.equals("object")) return object(root, schema, value, false, ",");
    if (type.equals("array")) {
      String[] parts = value.split(",", -1);
      if (parts.length > 200) throw new Unsupported();
      JsonNode item = OpenApiContract.ref(root, schema.path("items"));
      if (
        !Set.of("string", "number", "integer", "boolean").contains(Json.text(item, "type"))
      ) throw new Unsupported();
      ArrayNode array = Json.arr();
      for (String part : parts) array.add(primitive(item, segment(part)));
      return array;
    }
    return primitive(schema, segment(value));
  }

  static final class Unsupported extends IllegalArgumentException {}

  static JsonNode object(
    JsonNode root,
    JsonNode schema,
    String raw,
    boolean explode,
    String delimiter
  ) throws Exception {
    String[] parts = raw.split(java.util.regex.Pattern.quote(delimiter), -1);
    if (parts.length > 200) throw new Unsupported();
    if (!explode) Json.require(parts.length % 2 == 0, "Odd object key/value fields");
    ObjectNode result = Json.obj();
    for (int i = 0; i < parts.length; ) {
      String key, value;
      if (explode) {
        String part = parts[i++];
        int split = part.indexOf('=');
        Json.require(split > 0, "Object pair needs literal equals separator");
        key = segment(part.substring(0, split));
        value = segment(part.substring(split + 1));
      } else {
        key = segment(parts[i++]);
        value = segment(parts[i++]);
      }
      Json.require(
        !key.isEmpty() && key.length() <= 200 && !result.has(key),
        "Empty/oversized/duplicate object key"
      );
      JsonNode property = schema.path("properties").path(key);
      if (property.isMissingNode()) {
        property = schema.path("additionalProperties");
        if (property.isBoolean() && !property.asBoolean()) {
          result.put(key, value);
          continue;
        }
        if (!property.isObject()) throw new Unsupported();
      }
      JsonNode resolved = OpenApiContract.ref(root, property);
      if (
        !Set.of("string", "number", "integer", "boolean").contains(Json.text(resolved, "type"))
      ) throw new Unsupported();
      result.set(key, primitive(resolved, value));
    }
    return result;
  }

  static JsonNode primitive(JsonNode schema, String value) throws Exception {
    return switch (Json.text(schema, "type")) {
      case "string" -> Json.M.getNodeFactory().textNode(value);
      case "integer" -> {
        Json.require(value.matches("-?(0|[1-9][0-9]*)"), "Integer required");
        yield SchemaCheck.parse(value);
      }
      case "number" -> {
        Json.require(
          value.matches("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?"),
          "Number required"
        );
        yield SchemaCheck.parse(value);
      }
      case "boolean" -> {
        Json.require(Set.of("true", "false").contains(value), "Boolean required");
        yield SchemaCheck.parse(value);
      }
      default -> null;
    };
  }
}
