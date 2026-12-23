package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;

/** Data-only reusable graph definition. No expressions, source code, requests, credentials or network. */
final class WorkflowScenario {

  static ObjectNode validate(JsonNode scenario) {
    if (scenario.path("version").asInt() == 2) return WorkflowV2.validate(scenario);
    Json.fields(
      scenario,
      Set.of("version", "name", "entry", "maxSteps", "nodes", "layout"),
      "workflow scenario"
    );
    Json.require(
      scenario.path("version").isIntegralNumber() && scenario.path("version").asInt() == 1,
      "Scenario version1 required"
    );
    validateLayout(scenario);
    String name = Json.text(scenario, "name"),
      entry = Json.text(scenario, "entry");
    Json.require(!name.isBlank() && name.length() <= 200, "Scenario name1..200 required");
    integer(scenario, "maxSteps", 1, 500);
    JsonNode nodes = scenario.path("nodes");
    Json.require(
      nodes.isArray() && !nodes.isEmpty() && nodes.size() <= 100,
      "Scenario requires1..100 nodes"
    );
    Set<String> ids = new HashSet<>();
    for (JsonNode node : nodes) {
      Json.fields(
        node,
        Set.of(
          "id",
          "requestId",
          "repeat",
          "retries",
          "delayMs",
          "onSuccess",
          "onFailure",
          "condition"
        ),
        "workflow node"
      );
      String id = Json.text(node, "id"),
        request = Json.text(node, "requestId");
      Json.require(
        id.matches("[A-Za-z][A-Za-z0-9_-]{0,99}") &&
          ids.add(id) &&
          !request.isBlank() &&
          request.length() <= 200,
        "Distinct plain node IDs and requestID required"
      );
      integer(node, "repeat", 1, 20);
      integer(node, "retries", 0, 3);
      integer(node, "delayMs", 0, 10000);
      for (String edge : List.of("onSuccess", "onFailure"))
        Json.require(
          node.path(edge).isTextual() && Json.text(node, edge).length() <= 100,
          "Explicit edge destination or empty termination required"
        );
      JsonNode condition = node.path("condition");
      Json.fields(condition, Set.of("kind", "status"), "workflow condition");
      String kind = Json.text(condition, "kind");
      Json.require(
        Set.of("always", "previous-passed", "previous-failed", "previous-status").contains(kind),
        "Unsupported workflow condition"
      );
      if (kind.equals("previous-status")) integer(condition, "status", 100, 599);
      else Json.require(!condition.has("status"), "Status only for previous-status condition");
    }
    Json.require(ids.contains(entry), "Entry node missing");
    for (JsonNode node : nodes)
      for (String edge : List.of("onSuccess", "onFailure")) {
        String target = Json.text(node, edge);
        Json.require(target.isEmpty() || ids.contains(target), "Dangling workflow edge");
      }
    Set<String> reached = new HashSet<>();
    Deque<String> pending = new ArrayDeque<>();
    pending.add(entry);
    while (!pending.isEmpty()) {
      String id = pending.removeFirst();
      if (!reached.add(id)) continue;
      JsonNode node = find(scenario, id);
      for (String edge : List.of("onSuccess", "onFailure"))
        if (!Json.text(node, edge).isEmpty()) pending.add(Json.text(node, edge));
    }
    Json.require(
      reached.equals(ids),
      "Unreachable nodes refused;remove them or connect explicitly"
    );
    return ((ObjectNode) scenario).deepCopy();
  }

  static void validateLayout(JsonNode s) {
    if (!s.has("layout")) return;
    JsonNode layout = s.path("layout");
    Json.require(layout.isObject() && layout.size() <= 100, "Invalid workflow layout");
    var fields = layout.fields();
    while (fields.hasNext()) {
      var e = fields.next();
      Json.require(e.getKey().matches("[A-Za-z][A-Za-z0-9_-]{0,99}"), "Invalid layout node ID");
      Json.fields(e.getValue(), Set.of("x", "y"), "node position");
      integer(e.getValue(), "x", 20, 5000);
      integer(e.getValue(), "y", 50, 10000);
      Json.require(
        java.util.stream.StreamSupport.stream(s.path("nodes").spliterator(), false).anyMatch(n ->
          Json.text(n, "id").equals(e.getKey())
        ),
        "Layout references missing node"
      );
    }
  }

  static void integer(JsonNode node, String key, int min, int max) {
    JsonNode n = node.path(key);
    Json.require(
      n.isIntegralNumber() && n.canConvertToInt() && n.asInt() >= min && n.asInt() <= max,
      key + " outside supported integer range"
    );
  }

  static JsonNode find(JsonNode scenario, String id) {
    for (JsonNode node : scenario.path("nodes")) if (Json.text(node, "id").equals(id)) return node;
    throw new IllegalArgumentException("Missing node");
  }

  static ObjectNode bind(JsonNode scenario, JsonNode workspace) {
    ObjectNode plan = validate(scenario);
    Json.validateWorkspace(workspace);
    Map<String, JsonNode> requests = new HashMap<>();
    for (JsonNode request : workspace.path("requests"))
      requests.put(Json.text(request, "id"), request);
    for (JsonNode node : plan.path("nodes")) {
      if (plan.path("version").asInt() == 2 && !WorkflowV2.sends(node)) continue;
      JsonNode request = requests.get(Json.text(node, "requestId"));
      Json.require(request != null, "Scenario request no longer exists");
      Json.require(
        Set.of("http", "graphql").contains(Json.text(request, "protocol")),
        "Workflow execution supports finite HTTP/GraphQL only"
      );
      Json.require(
        node.path("retries").asInt() == 0 ||
          (Json.text(request, "protocol").equals("http") &&
            Set.of("GET", "HEAD").contains(Json.text(request, "method"))),
        "Explicit retries allowed only for HTTP GET/HEAD;mutation retries refused"
      );
      if (WorkflowV2.type(node).equals("poll")) Json.require(
        Json.text(request, "protocol").equals("http") && Json.text(request, "method").equals("GET"),
        "Poll requires HTTP GET"
      );
    }
    return plan;
  }

  static Path path(Store store) {
    Path path = store.root.resolve("workflow-scenario.json");
    Json.require(!Files.isSymbolicLink(path), "Scenario symlink refused");
    return path;
  }

  static ObjectNode save(Store store, JsonNode scenario) throws Exception {
    ObjectNode plan = validate(scenario);
    byte[] bytes = Json.M.writeValueAsBytes(plan);
    Json.require(bytes.length <= 65536, "Scenario definition exceeds64KB");
    Files.createDirectories(store.root);
    Store.atomicMeta(path(store), plan);
    return Json.obj().put(
      "message",
      "Graph scenario definition saved locally. IDs/edges/conditions only,no request bodies or credentials. Nothing executed."
    );
  }

  static ObjectNode load(Store store) throws Exception {
    Path path = path(store);
    if (!Files.exists(path)) return Json.obj().put("found", false);
    return Json.obj()
      .put("found", true)
      .set("scenario", validate(SchemaCheck.parse(DirectoryReadback.read(path, 65536))));
  }
}
