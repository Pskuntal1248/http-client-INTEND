package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;

/** One explicit local ordered ID selection per project, no requests or secrets. */
final class RunnerSelection {

  static Path path(Store store) {
    Path p = store.root.resolve("runner-selection.json");
    Json.require(!Files.isSymbolicLink(p), "Runner selection must not be symlink");
    return p;
  }

  static ObjectNode validate(JsonNode value) {
    Json.fields(value, Set.of("version", "requestIds"), "runner selection");
    Json.require(
      value.path("version").isIntegralNumber() && value.path("version").asInt() == 1,
      "Selection version1 required"
    );
    JsonNode ids = value.path("requestIds");
    Json.require(ids.isArray() && !ids.isEmpty() && ids.size() <= 100, "Select1..100 requestIDs");
    Set<String> seen = new HashSet<>();
    for (JsonNode id : ids)
      Json.require(
        id.isTextual() &&
          !id.asText().isBlank() &&
          id.asText().length() <= 200 &&
          seen.add(id.asText()),
        "Distinct nonempty requestIDs required"
      );
    return ((ObjectNode) value).deepCopy();
  }

  static ObjectNode save(Store store, JsonNode value) throws Exception {
    ObjectNode data = validate(value);
    Path file = path(store);
    Files.createDirectories(store.root);
    Path tmp = Files.createTempFile(store.root, ".runner-", ".pending");
    try {
      Store.privateFile(tmp);
      Files.write(tmp, Json.M.writeValueAsBytes(data));
      Store.force(tmp);
      Store.replace(tmp, file);
    } finally {
      Files.deleteIfExists(tmp);
    }
    return Json.obj().put(
      "message",
      "Ordered request IDs saved locally. No requests sent. Load explicitly; review live requests before running."
    );
  }

  static JsonNode load(Store store) throws Exception {
    Path file = path(store);
    if (!Files.exists(file)) return Json.obj().put("found", false);
    Json.require(Files.size(file) <= 65536, "Runner selection exceeds64KB");
    JsonNode data = SchemaCheck.parse(Files.readString(file));
    validate(data);
    return Json.obj().put("found", true).set("selection", data);
  }

  static void delete(Store store) throws Exception {
    Files.deleteIfExists(path(store));
  }
}
