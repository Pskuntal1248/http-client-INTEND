package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;

final class Legacy {

  static JsonNode preview(Store store) throws Exception {
    String prefix = "legacy-" + UUID.randomUUID();
    ArrayNode envs = Json.arr(),
      requests = Json.arr(),
      warnings = Json.arr();
    Map<String, String> ids = new HashMap<>();
    JsonNode config = Json.obj();
    Path cp = store.root.resolve("intend-config.json");
    if (Files.exists(cp)) {
      Json.require(Files.size(cp) <= Json.LIMIT, "Legacy config too large");
      config = Json.M.readTree(Files.readAllBytes(cp));
    }
    for (String kind : List.of("DEV", "PROD")) {
      String id = prefix + "-" + kind.toLowerCase(Locale.ROOT);
      ids.put(kind, id);
      String base = "http://localhost:8080";
      JsonNode node = config.path("environments").path(kind);
      if (node.isMissingNode()) node = config.path(kind);
      String candidate = Json.text(node, "BASE_URL");
      try {
        if (!candidate.isEmpty()) {
          Json.url(candidate, false);
          if (!candidate.contains("?")) base = candidate;
        }
      } catch (Exception ignored) {}
      ObjectNode env = Json.obj()
        .put("id", id)
        .put("name", "Legacy " + kind);
      env.set("values", Json.arr().add(Json.pair("BASE_URL", base)).add(Json.pair("ENV", kind)));
      envs.add(env);
    }
    warnings
      .add(
        "Legacy files are read only. Credentials and captured/idempotency state are not imported. Re-enter Auth credentials."
      )
      .add(
        "Saved requests are pinned to copied DEV/PROD environments. History lacks metadata and is provisionally pinned to copied DEV. Review all destinations before sending."
      );
    for (String filename : List.of("saved-requests.json", "history.json")) {
      Path p = store.root.resolve(filename);
      if (!Files.exists(p)) continue;
      Json.require(Files.size(p) <= 20 * 1024 * 1024, "Legacy file too large");
      JsonNode rows = Json.M.readTree(Files.readAllBytes(p));
      Json.require(rows.isArray(), "Legacy file must be an array");
      int i = 0;
      for (JsonNode row : rows) {
        if (i++ >= 1000) break;
        ObjectNode r = Json.obj()
          .put("id", UUID.randomUUID().toString())
          .put("name", row.path("name").asText("History " + i))
          .put(
            "collection",
            filename.startsWith("history") ? "Imported history" : "Imported saved requests"
          )
          .put("protocol", "http")
          .put(
            "environmentId",
            ids.get(
              filename.startsWith("history")
                ? "DEV"
                : row.path("env").asText("DEV").equalsIgnoreCase("PROD")
                  ? "PROD"
                  : "DEV"
            )
          )
          .put("method", row.path("method").asText("GET"))
          .put("url", Json.text(row, "url"))
          .put("body", Json.text(row, "body"))
          .put("variables", "{}")
          .put("notes", "Imported copy. Re-enter credentials and review destination.");
        r.set("headers", Json.arr());
        r.set("captures", Json.arr());
        r.set("assertions", Json.arr());
        String kind = switch (Json.text(row, "auth")) {
          case "BEARER_TOKEN" -> "bearer";
          case "BASIC_AUTH" -> "basic";
          case "API_KEY" -> "apiKey";
          default -> "none";
        };
        r.set("auth", Json.obj().put("kind", kind).put("username", "").put("secret", ""));
        ArrayNode params = Json.arr();
        row
          .path("params")
          .fields()
          .forEachRemaining(e ->
            params.add(
              Json.pair(e.getKey(), Json.sensitive(e.getKey()) ? "" : e.getValue().asText()).put(
                "secret",
                Json.sensitive(e.getKey())
              )
            )
          );
        r.set("params", params);
        try {
          Json.validateRequest(r);
          requests.add(r);
        } catch (Exception e) {
          warnings.add("Skipped invalid legacy entry " + i + " in " + filename);
        }
      }
    }
    ObjectNode result = Json.obj();
    result.set("requests", requests);
    result.set("environments", envs);
    result.set("warnings", warnings);
    return result;
  }
}
