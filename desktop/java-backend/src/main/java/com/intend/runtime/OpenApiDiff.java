package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Bounded structural delta, not an inferred compatibility verdict. Values omitted. */
final class OpenApiDiff {

  static ObjectNode compare(String before, String after) throws Exception {
    JsonNode a = OpenApiContract.spec(before),
      b = OpenApiContract.spec(after);
    Set<String> old = new TreeSet<>(),
      next = new TreeSet<>();
    for (JsonNode o : OpenApiContract.operations(before).path("operations"))
      old.add(Json.text(o, "label"));
    for (JsonNode o : OpenApiContract.operations(after).path("operations"))
      next.add(Json.text(o, "label"));
    ArrayNode added = Json.arr(),
      removed = Json.arr(),
      changes = Json.arr();
    for (String s : next) if (!old.contains(s)) added.add(s);
    for (String s : old) if (!next.contains(s)) removed.add(s);
    int[] budget = { 0 };
    walk(a, b, "", changes, 0, budget);
    return finish(added, removed, changes);
  }

  static ObjectNode finish(ArrayNode added, ArrayNode removed, ArrayNode changes) {
    ObjectNode report = Json.obj()
      .put("kind", "offline-openapi-structural-diff-v1")
      .put("state", "complete")
      .put(
        "note",
        "Structural comparison only,not compatibility assurance. Paths/names may be private;values/examples omitted. Local refs compared as data,not semantic equivalence."
      );
    report.set("addedOperations", added);
    report.set("removedOperations", removed);
    report.set("changes", changes);
    return report;
  }

  static void walk(JsonNode a, JsonNode b, String path, ArrayNode out, int depth, int[] budget) {
    Json.require(
      depth <= 32 && ++budget[0] <= 20000,
      "Diff exceeds depth32/20knodes. Split specs;no truncated report."
    );
    if (a.equals(b)) return;
    if (a.isObject() && b.isObject()) {
      Set<String> keys = new TreeSet<>();
      a.fieldNames().forEachRemaining(keys::add);
      b.fieldNames().forEachRemaining(keys::add);
      for (String key : keys) {
        String p = path + "/" + SchemaCheck.escape(key);
        if (!a.has(key)) add(out, p, "added");
        else if (!b.has(key)) add(out, p, "removed");
        else walk(a.get(key), b.get(key), p, out, depth + 1, budget);
      }
    } else if (a.isArray() && b.isArray()) {
      int n = Math.max(a.size(), b.size());
      for (int i = 0; i < n; i++) {
        String p = path + "/" + i;
        if (i >= a.size()) add(out, p, "added");
        else if (i >= b.size()) add(out, p, "removed");
        else walk(a.get(i), b.get(i), p, out, depth + 1, budget);
      }
    } else add(out, path, "changed");
  }

  static void add(ArrayNode out, String path, String kind) {
    Json.require(out.size() < 500, "Diff exceeds500changes. Split specs;no truncated report.");
    out.add(Json.obj().put("path", path).put("change", kind));
  }
}
