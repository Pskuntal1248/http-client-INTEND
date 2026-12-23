package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Data-only typed nodes. No script evaluation;response values remain private run memory. */
final class WorkflowV2 {

  static String type(JsonNode n) {
    return n.path("type").asText("request");
  }

  static boolean sends(JsonNode n) {
    return Set.of("request", "poll").contains(type(n));
  }

  static ObjectNode validate(JsonNode s) {
    Json.fields(
      s,
      Set.of("version", "name", "entry", "maxSteps", "nodes", "layout"),
      "typed workflow"
    );
    Json.require(
      s.path("version").asInt() == 2 &&
        !Json.text(s, "name").isBlank() &&
        Json.text(s, "name").length() <= 200,
      "Typed workflow version/name invalid"
    );
    WorkflowScenario.integer(s, "maxSteps", 1, 500);
    Json.require(
      s.path("nodes").isArray() && s.path("nodes").size() > 0 && s.path("nodes").size() <= 100,
      "Typed workflow requires1..100nodes"
    );
    WorkflowScenario.validateLayout(s);
    Set<String> ids = new HashSet<>();
    for (JsonNode n : s.path("nodes")) {
      Json.fields(
        n,
        Set.of(
          "id",
          "type",
          "requestId",
          "repeat",
          "retries",
          "delayMs",
          "onSuccess",
          "onFailure",
          "condition",
          "predicate",
          "bindings",
          "maxAttempts",
          "waitMs",
          "timeoutMs",
          "stopState"
        ),
        "typed node"
      );
      Json.require(
        Json.text(n, "id").matches("[A-Za-z][A-Za-z0-9_-]{0,99}") &&
          ids.add(Json.text(n, "id")) &&
          Set.of("request", "assert", "if", "poll", "stop").contains(type(n)),
        "Invalid typed node ID/type"
      );
      for (String edge : List.of("onSuccess", "onFailure"))
        Json.require(n.path(edge).isTextual(), "Explicit routes required");
      if (n.has("condition")) Json.require(
        Json.text(n.path("condition"), "kind").equals("always") && n.path("condition").size() == 1,
        "Typed nodes use explicit predicates;legacy conditions require explicit conversion"
      );
      if (sends(n)) {
        Json.require(!Json.text(n, "requestId").isBlank(), "Request required");
        WorkflowScenario.integer(n, "repeat", 1, 20);
        WorkflowScenario.integer(n, "retries", 0, 3);
        WorkflowScenario.integer(n, "delayMs", 0, 10000);
        Json.require(
          n.path("bindings").isArray() && n.path("bindings").size() <= 30,
          "Bindings array required,max30"
        );
        Set<String> boundTargets = new HashSet<>();
        for (JsonNode b : n.path("bindings")) {
          Json.require(
            boundTargets.add(
              Json.text(b, "target") + ":" + Json.text(b, "key").toLowerCase(Locale.ROOT)
            ),
            "Duplicate binding destination refused"
          );
          Json.fields(b, Set.of("source", "pointer", "target", "key", "prefix"), "binding");
          Json.require(
            !Json.text(b, "source").isBlank() &&
              pointer(Json.text(b, "pointer")) &&
              Set.of("header", "query", "body", "path").contains(Json.text(b, "target")) &&
              Json.text(b, "key").matches("[A-Za-z][A-Za-z0-9_-]{0,99}") &&
              b.path("prefix").isTextual() &&
              Json.text(b, "prefix").length() <= 200,
            "Invalid binding"
          );
        }
        if (type(n).equals("poll")) {
          Json.require(
            Json.text(n.path("predicate"), "source").equals(Json.text(n, "id")),
            "Poll predicate must inspect its own latest response"
          );
          WorkflowScenario.integer(n, "maxAttempts", 1, 100);
          WorkflowScenario.integer(n, "waitMs", 0, 10000);
          WorkflowScenario.integer(n, "timeoutMs", 100, 300000);
          Json.require(
            n.path("repeat").asInt() == 1 && n.path("retries").asInt() == 0,
            "Poll owns its GET attempt bounds,no repeat/retry nesting"
          );
        }
      }
      if (Set.of("assert", "if", "poll").contains(type(n))) {
        JsonNode p = n.path("predicate");
        Json.fields(p, Set.of("source", "pointer", "operator", "expected"), "predicate");
        Json.require(
          !Json.text(p, "source").isBlank() &&
            pointer(Json.text(p, "pointer")) &&
            Set.of("equals", "notEquals", "exists", "greaterThan", "lessThan").contains(
              Json.text(p, "operator")
            ) &&
            p.has("expected") &&
            p.path("expected").isValueNode() &&
            p.path("expected").toString().length() <= 4096,
          "Invalid typed predicate"
        );
      }
      if (type(n).equals("stop")) Json.require(
        Set.of("passed", "failed").contains(Json.text(n, "stopState")) &&
          Json.text(n, "onSuccess").isEmpty() &&
          Json.text(n, "onFailure").isEmpty(),
        "Stop needs explicit outcome/no outgoing route"
      );
    }
    Json.require(ids.contains(Json.text(s, "entry")), "Missing entry");
    for (JsonNode n : s.path("nodes")) {
      for (String edge : List.of("onSuccess", "onFailure"))
        Json.require(
          Json.text(n, edge).isEmpty() || ids.contains(Json.text(n, edge)),
          "Dangling typed route"
        );
      for (JsonNode b : n.path("bindings"))
        Json.require(
          ids.contains(Json.text(b, "source")) &&
            sends(WorkflowScenario.find(s, Json.text(b, "source"))) &&
            !Json.text(b, "source").equals(Json.text(n, "id")),
          "Missing/self binding source"
        );
      if (n.has("predicate")) Json.require(
        ids.contains(Json.text(n.path("predicate"), "source")) &&
          sends(WorkflowScenario.find(s, Json.text(n.path("predicate"), "source"))),
        "Missing/nonresponse predicate source"
      );
    }
    Set<String> reached = new HashSet<>();
    Deque<String> queue = new ArrayDeque<>();
    queue.add(Json.text(s, "entry"));
    while (!queue.isEmpty()) {
      String id = queue.removeFirst();
      if (!reached.add(id)) continue;
      JsonNode n = WorkflowScenario.find(s, id);
      for (String edge : List.of("onSuccess", "onFailure"))
        if (!Json.text(n, edge).isEmpty()) queue.add(Json.text(n, edge));
    }
    Json.require(reached.equals(ids), "Unreachable typed nodes refused");
    return ((ObjectNode) s).deepCopy();
  }

  static boolean pointer(String p) {
    try {
      com.fasterxml.jackson.core.JsonPointer.compile(p);
      return p.length() <= 500 && (p.isEmpty() || p.startsWith("/"));
    } catch (Exception e) {
      return false;
    }
  }

  static JsonNode value(
    Map<String, JsonNode> responses,
    String source,
    String pointer
  ) throws Exception {
    JsonNode r = responses.get(source);
    Json.require(r != null, "Source has not executed on this branch");
    JsonNode body = SchemaCheck.parse(Json.text(r, "body"));
    return body.at(pointer);
  }

  static boolean predicate(JsonNode p, Map<String, JsonNode> responses) throws Exception {
    JsonNode actual = value(responses, Json.text(p, "source"), Json.text(p, "pointer")),
      expected = p.path("expected");
    String op = Json.text(p, "operator");
    if (op.equals("exists")) return !actual.isMissingNode();
    Json.require(
      !actual.isMissingNode() && actual.isValueNode(),
      "Predicate source missing/not scalar"
    );
    return switch (op) {
      case "equals" -> actual.isNumber() && expected.isNumber()
        ? actual.decimalValue().compareTo(expected.decimalValue()) == 0
        : actual.equals(expected);
      case "notEquals" -> actual.isNumber() && expected.isNumber()
        ? actual.decimalValue().compareTo(expected.decimalValue()) != 0
        : !actual.equals(expected);
      case "greaterThan" -> actual.isNumber() &&
        expected.isNumber() &&
        actual.decimalValue().compareTo(expected.decimalValue()) > 0;
      case "lessThan" -> actual.isNumber() &&
        expected.isNumber() &&
        actual.decimalValue().compareTo(expected.decimalValue()) < 0;
      default -> false;
    };
  }

  static ObjectNode boundRequest(
    JsonNode original,
    JsonNode node,
    Map<String, JsonNode> responses
  ) throws Exception {
    ObjectNode r = original.deepCopy();
    for (JsonNode b : node.path("bindings")) {
      JsonNode v = value(responses, Json.text(b, "source"), Json.text(b, "pointer"));
      Json.require(
        v.isValueNode() && !v.isNull() && v.asText().length() <= 65536,
        "Binding needs bounded nonnull scalar"
      );
      String val = Json.text(b, "prefix") + v.asText(),
        key = Json.text(b, "key");
      Json.require(
        !val.contains("{{") && !val.contains("\r") && !val.contains("\n"),
        "Unsafe binding value"
      );
      switch (Json.text(b, "target")) {
        case "header":
        case "query": {
          String field = Json.text(b, "target").equals("header") ? "headers" : "params";
          if (field.equals("headers")) Json.require(
            !Set.of(
              "host",
              "content-length",
              "transfer-encoding",
              "connection",
              "proxy-authorization"
            ).contains(key.toLowerCase(Locale.ROOT)),
            "Unsafe bound header"
          );
          ArrayNode rows = Json.arr();
          for (JsonNode pair : r.path(field))
            if (!Json.text(pair, "key").equalsIgnoreCase(key)) rows.add(pair);
          rows.add(Json.pair(key, val));
          r.set(field, rows);
          break;
        }
        case "body": {
          Json.require(
            Set.of("", "raw").contains(Json.text(r, "bodyMode")),
            "Body binding needs raw JSON object"
          );
          JsonNode body = SchemaCheck.parse(Json.text(r, "body"));
          Json.require(body.isObject(), "Body binding needs JSON object");
          ((ObjectNode) body).set(
            key,
            Json.text(b, "prefix").isEmpty() ? v : Json.M.getNodeFactory().textNode(val)
          );
          r.put("body", body.toString());
          break;
        }
        case "path": {
          Json.require(
            Json.text(b, "prefix").isEmpty() && !val.equals(".") && !val.equals(".."),
            "Invalid path binding"
          );
          String marker = "{" + key + "}";
          URI u = URI.create(Json.text(r, "url").replace(marker, "INTENDBINDING"));
          Json.require(
            !u.getRawAuthority().contains("INTENDBINDING") &&
              u.getRawPath().contains("INTENDBINDING") &&
              !Optional.ofNullable(u.getRawQuery()).orElse("").contains("INTENDBINDING"),
            "Path binding marker must be in path"
          );
          String encoded = URLEncoder.encode(val, StandardCharsets.UTF_8).replace("+", "%20");
          r.put("url", Json.text(r, "url").replace(marker, encoded));
          break;
        }
        default:
          throw new IllegalArgumentException("Invalid binding target");
      }
    }
    Json.require(
      !Json.text(r, "url").contains("{") && !Json.text(r, "url").contains("}"),
      "Unresolved path marker"
    );
    Json.url(Json.text(r, "url"), false);
    return r;
  }
}
