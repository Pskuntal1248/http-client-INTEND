package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Offline exact retained run comparison. No values, request contents or network. */
final class ResponseCompare {

  static ObjectNode compare(Engine e, JsonNode args) throws Exception {
    Json.fields(
      args,
      Set.of("beforeId", "afterId", "requireMatchingConfiguration"),
      "response comparison"
    );
    String before = Json.text(args, "beforeId"),
      after = Json.text(args, "afterId");
    Json.require(!before.equals(after), "Choose two different completed run IDs");
    Engine.Run ar = e.run(before),
      br = e.run(after);
    JsonNode a = ar.snapshot(),
      b = br.snapshot();
    boolean available =
        !ar.configurationFingerprint.isEmpty() && !br.configurationFingerprint.isEmpty(),
      matching = available && ar.configurationFingerprint.equals(br.configurationFingerprint);
    if (args.has("requireMatchingConfiguration")) Json.require(
      args.path("requireMatchingConfiguration").isBoolean(),
      "Matching configuration flag must be boolean"
    );
    if (args.path("requireMatchingConfiguration").asBoolean()) Json.require(
      matching,
      "Pinned comparison configuration differs or is unavailable. Request, environment, folder/session values may have changed. Send two matching configurations and review again."
    );
    for (var r : List.of(a, b))
      Json.require(
        Json.text(r, "state").equals("complete") && r.path("events").isEmpty(),
        "Completed nonstreaming responses only"
      );
    Json.require(
      Set.of("http", "graphql").contains(ar.originalProtocol) &&
        Set.of("http", "graphql").contains(br.originalProtocol),
      "HTTP/GraphQL response comparison only"
    );
    String x = Json.text(a, "body"),
      y = Json.text(b, "body");
    Json.require(
      x.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 256 * 1024 &&
        y.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 256 * 1024,
      "Comparison body bound256KBeach"
    );
    ObjectNode out = Json.obj()
      .put("kind", "offline-retained-response-comparison-v1")
      .put("beforeId", before)
      .put("afterId", after)
      .put("sameRequestId", Json.text(a, "requestId").equals(Json.text(b, "requestId")))
      .put("configurationIdentityAvailable", available)
      .put("sameExecutionConfiguration", matching)
      .put(
        "sameResolvedDestination",
        ar.target != null && br.target != null && ar.target.equals(br.target)
      )
      .put("sameOriginalMethod", ar.originalMethod.equals(br.originalMethod))
      .put("beforeStatus", a.path("status").asInt())
      .put("afterStatus", b.path("status").asInt())
      .put("beforeElapsedMs", a.path("elapsedMs").asLong())
      .put("afterElapsedMs", b.path("elapsedMs").asLong())
      .put("beforeBytes", a.path("bytes").asLong())
      .put("afterBytes", b.path("bytes").asLong())
      .put("bodyTextEqual", x.equals(y))
      .put(
        "note",
        "Exact retained completed run IDs,not current editor. Not a regression/compatibility/performance verdict. Different requests/methods allowed and disclosed;execution configuration identity includes full request, resolved folder/environment values and relevant session secrets/captures at start. Salted fingerprints are kept in memory only and never disclosed. Resolved destinations compared when available. Dynamic values/cookies/certificate contents/server state and final wire equality are NOT established. JSON structural paths may contain private key names;actual values/headers/bodies omitted. Header-name changes only,no value comparison. No network,model,save."
      );
    Set<String> ah = names(a),
      bh = names(b);
    ArrayNode added = Json.arr(),
      removed = Json.arr();
    for (String h : bh) if (!ah.contains(h)) added.add(h);
    for (String h : ah) if (!bh.contains(h)) removed.add(h);
    out.set("addedHeaderNames", added);
    out.set("removedHeaderNames", removed);
    JsonNode ja, jb;
    try {
      ja = SchemaCheck.parse(x);
      jb = SchemaCheck.parse(y);
    } catch (Exception invalid) {
      return out.put("bodyComparison", "text-equality-only-nonJSON");
    }
    ArrayNode changes = Json.arr();
    int[] budget = new int[2];
    walk(ja, jb, "", changes, 0, budget);
    out.put("valueChanges", budget[1]);
    out.put("bodyComparison", "JSON-structural-locations");
    out.set("changes", changes);
    return out;
  }

  static String type(JsonNode n) {
    return n.isNumber() ? "number" : n.getNodeType().name().toLowerCase(Locale.ROOT);
  }

  static void walk(
    JsonNode a,
    JsonNode b,
    String path,
    ArrayNode changes,
    int depth,
    int[] budget
  ) {
    Json.require(
      depth <= 32 && ++budget[0] <= 20000 && path.length() <= 8192,
      "Comparison exceeds depth/node/path bounds;no partial report"
    );
    if (a.equals(b)) return;
    if (!type(a).equals(type(b))) {
      OpenApiDiff.add(changes, path, "type_changed");
      ((ObjectNode) changes.get(changes.size() - 1))
        .put("beforeType", type(a))
        .put("afterType", type(b));
      return;
    }
    if (a.isObject()) {
      Set<String> keys = new TreeSet<>();
      a.fieldNames().forEachRemaining(keys::add);
      b.fieldNames().forEachRemaining(keys::add);
      Json.require(keys.size() <= 20000, "Comparison object bound");
      for (String k : keys) {
        String p = path + "/" + SchemaCheck.escape(k);
        if (!a.has(k)) OpenApiDiff.add(changes, p, "added");
        else if (!b.has(k)) OpenApiDiff.add(changes, p, "removed");
        else walk(a.get(k), b.get(k), p, changes, depth + 1, budget);
      }
    } else if (a.isArray()) {
      if (a.size() != b.size()) {
        OpenApiDiff.add(changes, path, "array_length_changed");
        ((ObjectNode) changes.get(changes.size() - 1))
          .put("beforeLength", a.size())
          .put("afterLength", b.size());
      }
      Json.require(Math.min(a.size(), b.size()) <= 20000, "Comparison array bound");
      for (int i = 0; i < Math.min(a.size(), b.size()); i++) walk(
        a.get(i),
        b.get(i),
        path + "/" + i,
        changes,
        depth + 1,
        budget
      );
    } else {
      budget[1]++;
      OpenApiDiff.add(changes, path, "changed");
    }
  }

  static Set<String> names(JsonNode r) {
    Set<String> names = new TreeSet<>();
    for (JsonNode h : r.path("headers")) names.add(Json.text(h, "key").toLowerCase(Locale.ROOT));
    return names;
  }
}
