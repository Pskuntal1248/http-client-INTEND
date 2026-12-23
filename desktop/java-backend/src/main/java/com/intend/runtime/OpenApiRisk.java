package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Conservative change hints, never a compatibility pass. No values/examples returned. */
final class OpenApiRisk {

  static final Set<String> METHODS = Set.of(
    "get",
    "post",
    "put",
    "patch",
    "delete",
    "head",
    "options"
  );

  static ObjectNode compare(String before, String after) throws Exception {
    JsonNode a = OpenApiContract.spec(before),
      b = OpenApiContract.spec(after);
    ArrayNode findings = Json.arr();
    int[] work = { 0 };
    var paths = a.path("paths").fields();
    while (paths.hasNext()) {
      var p = paths.next();
      JsonNode old = OpenApiContract.ref(a, p.getValue()),
        next = b.path("paths").has(p.getKey())
          ? OpenApiContract.ref(b, b.path("paths").get(p.getKey()))
          : Json.obj();
      for (String m : new TreeSet<>(METHODS))
        if (old.has(m)) {
          Json.require(++work[0] <= 1000, "Risk review operation bound1000");
          String op = m.toUpperCase(Locale.ROOT) + " " + p.getKey();
          if (!next.has(m)) {
            add(findings, op, "operation-removed");
            continue;
          }
          JsonNode x = OpenApiContract.ref(a, old.get(m)),
            y = OpenApiContract.ref(b, next.get(m));
          Map<String, JsonNode> xp = params(a, old, x),
            yp = params(b, next, y);
          for (var e : yp.entrySet()) {
            JsonNode v = e.getValue();
            if (
              v.path("required").asBoolean() &&
              (!xp.containsKey(e.getKey()) || !xp.get(e.getKey()).path("required").asBoolean())
            ) add(findings, op, "required-parameter-added-or-tightened");
          }
          for (var e : xp.entrySet())
            if (yp.containsKey(e.getKey())) OpenApiSchemaRisk.compare(
              a,
              b,
              e.getValue().path("schema"),
              yp.get(e.getKey()).path("schema"),
              findings,
              op,
              "parameter"
            );
          JsonNode xb = OpenApiContract.ref(a, x.path("requestBody")),
            yb = OpenApiContract.ref(b, y.path("requestBody"));
          if (yb.path("required").asBoolean() && !xb.path("required").asBoolean()) add(
            findings,
            op,
            "request-body-now-required"
          );
          removedMedia(
            findings,
            op,
            xb.path("content"),
            yb.path("content"),
            "request-media-removed"
          );
          schemaMedia(a, b, findings, op, xb.path("content"), yb.path("content"), "request-body");
          JsonNode xr = OpenApiContract.ref(a, x.path("responses")),
            yr = OpenApiContract.ref(b, y.path("responses"));
          var responses = xr.fields();
          while (responses.hasNext()) {
            var r = responses.next();
            if (!yr.has(r.getKey())) add(findings, op, "response-status-definition-removed");
            else {
              JsonNode xc = OpenApiContract.ref(a, r.getValue()).path("content"),
                yc = OpenApiContract.ref(b, yr.get(r.getKey())).path("content");
              removedMedia(findings, op, xc, yc, "response-media-removed");
              schemaMedia(a, b, findings, op, xc, yc, "response-body");
            }
          }
          if (
            !x.path("security").equals(y.path("security")) ||
            !a.path("security").equals(b.path("security"))
          ) add(findings, op, "security-definition-changed-review-required");
        }
    }
    ObjectNode out = Json.obj()
      .put("kind", "offline-openapi-change-risk-v1")
      .put("state", "incomplete")
      .put(
        "note",
        "Conservative hints only,never compatibility assurance or a breaking-change verdict. Checks removed operations,response definitions/media,required parameters/body,security changes. Selected schema shape/constraint/property/composition changes now flagged in common parameter/request/response media. These are direction-neutral structural changes,not proof of tightening or breakage. Annotation/vendor-extension changes ignored. Semantic refs equivalence/server/serialization/runtime behavior not analyzed. Schema bound10000/depth32;cyclic schemas qualified incomplete or rejected for cyclic ref chains. Ref siblings follow existing resolver and are not merged. Parameter content/response headers/encoding not analyzed. No findings is NOT a compatibility pass. Operation names may be private;values/examples/parameter names omitted. Top-level/path/operation local refs resolved;unsupported refs fail entire review."
      );
    out.set("findings", findings);
    return out;
  }

  static void schemaMedia(
    JsonNode a,
    JsonNode b,
    ArrayNode out,
    String op,
    JsonNode x,
    JsonNode y,
    String location
  ) {
    var fields = x.fields();
    while (fields.hasNext()) {
      var f = fields.next();
      if (y.has(f.getKey())) OpenApiSchemaRisk.compare(
        a,
        b,
        f.getValue().path("schema"),
        y.path(f.getKey()).path("schema"),
        out,
        op,
        location
      );
    }
  }

  static Map<String, JsonNode> params(JsonNode root, JsonNode item, JsonNode operation) {
    Map<String, JsonNode> out = new LinkedHashMap<>();
    for (JsonNode list : List.of(item.path("parameters"), operation.path("parameters"))) {
      Json.require(
        list.isMissingNode() || (list.isArray() && list.size() <= 200),
        "Risk parameter bound200"
      );
      for (JsonNode p : list) {
        p = OpenApiContract.ref(root, p);
        String name = Json.text(p, "name"),
          location = Json.text(p, "in");
        Json.require(
          !name.isEmpty() &&
            Set.of("path", "query", "header", "cookie").contains(location) &&
            (!p.has("required") || p.path("required").isBoolean()),
          "Invalid parameter for risk review"
        );
        out.put(
          location + ":" + (location.equals("header") ? name.toLowerCase(Locale.ROOT) : name),
          p
        );
      }
    }
    Json.require(out.size() <= 200, "Risk parameter bound200");
    return out;
  }

  static void removedMedia(ArrayNode out, String op, JsonNode a, JsonNode b, String code) {
    var keys = a.fieldNames();
    while (keys.hasNext()) if (!b.has(keys.next())) add(out, op, code);
  }

  static void add(ArrayNode out, String op, String code) {
    Json.require(out.size() < 200, "Risk findings bound200,split specs;no truncated report");
    out.add(Json.obj().put("operation", op).put("code", code));
  }
}
