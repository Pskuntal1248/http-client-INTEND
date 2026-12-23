package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;

/** Project-local data-only scenario library. No requests, credentials or execution. */
final class WorkflowLibrary {

  static Path path(Store s) {
    Path p = s.root.resolve("workflow-library.json");
    Json.require(!Files.isSymbolicLink(p), "Scenario library symlink refused");
    return p;
  }

  static ObjectNode read(Store s) throws Exception {
    Path p = path(s);
    if (!Files.exists(p)) {
      ObjectNode n = Json.obj().put("version", 1);
      n.set("entries", Json.arr());
      return n;
    }
    JsonNode n = SchemaCheck.parse(DirectoryReadback.read(p, 524288));
    Json.fields(n, Set.of("version", "entries"), "scenario library");
    Json.require(
      n.path("version").asInt() == 1 &&
        n.path("entries").isArray() &&
        n.path("entries").size() <= 20,
      "Invalid scenario library"
    );
    Set<String> ids = new HashSet<>();
    for (JsonNode e : n.path("entries")) {
      Json.fields(e, Set.of("id", "scenario"), "library entry");
      Json.require(
        Json.text(e, "id").matches("[a-f0-9-]{36}") && ids.add(Json.text(e, "id")),
        "Invalid library ID"
      );
      WorkflowScenario.validate(e.path("scenario"));
    }
    return (ObjectNode) n;
  }

  static String revision(JsonNode n) throws Exception {
    return HexFormat.of().formatHex(
      MessageDigest.getInstance("SHA-256").digest(Json.M.writeValueAsBytes(n))
    );
  }

  static ObjectNode list(Store s) throws Exception {
    ObjectNode n = read(s);
    ArrayNode entries = Json.arr();
    for (JsonNode e : n.path("entries"))
      entries.add(
        Json.obj()
          .put("id", Json.text(e, "id"))
          .put("name", Json.text(e.path("scenario"), "name"))
      );
    return Json.obj().put("revision", revision(n)).set("entries", entries);
  }

  static ObjectNode checked(Store s, String expected) throws Exception {
    ObjectNode n = read(s);
    Json.require(
      revision(n).equals(expected),
      "Scenario library changed;refresh before editing/loading"
    );
    return n;
  }

  static ObjectNode load(Store s, String id, String expected) throws Exception {
    ObjectNode n = checked(s, expected);
    for (JsonNode e : n.path("entries"))
      if (Json.text(e, "id").equals(id)) return Json.obj().set(
        "scenario",
        e.path("scenario").deepCopy()
      );
    throw new IllegalArgumentException("Scenario library entry missing");
  }

  static synchronized ObjectNode save(
    Store s,
    String id,
    String expected,
    JsonNode scenario
  ) throws Exception {
    ObjectNode valid = WorkflowScenario.validate(scenario),
      n = checked(s, expected);
    ArrayNode entries = (ArrayNode) n.path("entries");
    Json.require(Json.M.writeValueAsBytes(valid).length <= 65536, "Scenario exceeds64KB");
    String target = id;
    ObjectNode entry = null;
    if (id.isEmpty()) {
      Json.require(entries.size() < 20, "Scenario library full20;delete an entry explicitly");
      target = UUID.randomUUID().toString();
      entry = Json.obj().put("id", target);
      entries.add(entry);
    } else {
      for (JsonNode e : entries) if (Json.text(e, "id").equals(id)) entry = (ObjectNode) e;
      Json.require(entry != null, "Scenario entry missing;refresh library");
    }
    entry.set("scenario", valid);
    write(s, n);
    return list(s).put("selectedId", target);
  }

  static synchronized ObjectNode delete(Store s, String id, String expected) throws Exception {
    ObjectNode n = checked(s, expected);
    ArrayNode entries = (ArrayNode) n.path("entries");
    int at = -1;
    for (int i = 0; i < entries.size(); i++) if (Json.text(entries.get(i), "id").equals(id)) at = i;
    Json.require(at >= 0, "Scenario entry missing");
    entries.remove(at);
    write(s, n);
    return list(s);
  }

  static void write(Store s, ObjectNode n) throws Exception {
    Json.require(Json.M.writeValueAsBytes(n).length <= 524288, "Scenario library exceeds512KB");
    Files.createDirectories(s.root);
    Store.atomicMeta(path(s), n);
  }
}
