package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;

/** Explicit single private per-project declarative plan, no bodies/data/credentials. */
final class RunnerPlan {

  static Path path(Store store) {
    Path p = store.root.resolve("runner-plan.json");
    Json.require(!Files.isSymbolicLink(p), "Runner plan must not be symlink");
    return p;
  }

  static ObjectNode validate(JsonNode plan) {
    Json.fields(
      plan,
      Set.of("version", "steps", "repeats", "delayMs", "stopOnFailure"),
      "runner plan"
    );
    Json.require(
      plan.path("version").isIntegralNumber() &&
        plan.path("version").canConvertToInt() &&
        plan.path("version").asInt() == 1 &&
        plan.path("stopOnFailure").isBoolean(),
      "Plan version1/explicitstopOnFailurerequired"
    );
    JsonNode steps = plan.path("steps");
    Json.require(
      steps.isArray() && steps.size() >= 1 && steps.size() <= 100,
      "Plan needs1..100steps"
    );
    Set<String> ids = new HashSet<>();
    for (var step : steps) {
      Json.fields(step, Set.of("requestId", "condition"), "runner plan step");
      String id = Json.text(step, "requestId");
      Json.require(
        !id.isBlank() &&
          id.length() <= 200 &&
          ids.add(id) &&
          Set.of("always", "previous-passed", "previous-failed").contains(
            Json.text(step, "condition")
          ),
        "Plan requiresuniqueIDsandsupportedconditions"
      );
    }
    Json.require(
      plan.path("repeats").isIntegralNumber() &&
        plan.path("repeats").canConvertToInt() &&
        plan.path("repeats").asInt() >= 1 &&
        plan.path("repeats").asInt() <= 20 &&
        plan.path("delayMs").isIntegralNumber() &&
        plan.path("delayMs").canConvertToInt() &&
        plan.path("delayMs").asInt() >= 0 &&
        plan.path("delayMs").asInt() <= 10000 &&
        steps.size() * plan.path("repeats").asInt() <= 500,
      "Plan repeat1..20delay0..10000/500upperboundsends"
    );
    return ((ObjectNode) plan).deepCopy();
  }

  static ObjectNode save(Store store, JsonNode plan) throws Exception {
    ObjectNode value = validate(plan);
    Files.createDirectories(store.root);
    Path file = path(store),
      tmp = Files.createTempFile(store.root, ".runner-plan-", ".pending");
    try {
      Store.privateFile(tmp);
      Files.write(tmp, Json.M.writeValueAsBytes(value));
      Store.force(tmp);
      Store.replace(tmp, file);
    } finally {
      Files.deleteIfExists(tmp);
    }
    return Json.obj().put(
      "message",
      "Declarative runner plan saved locally. No request contents/data/secrets stored. Nothing sent."
    );
  }

  static ObjectNode load(Store store) throws Exception {
    Path file = path(store);
    if (!Files.exists(file)) return Json.obj().put("found", false);
    String text = DirectoryReadback.read(file, 65536);
    return Json.obj()
      .put("found", true)
      .set("plan", validate(SchemaCheck.parse(text)));
  }

  static void delete(Store store) throws Exception {
    Files.deleteIfExists(path(store));
  }
}
