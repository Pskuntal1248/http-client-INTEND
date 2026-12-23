package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;

/** Explicit private saved literal folder values; environment wins, no secret storage. */
final class FolderVariables {

  static String folder(String s) {
    String[] parts = s.split("/", -1);
    Json.require(
      parts.length >= 1 && parts.length <= 12 && s.length() <= 1200,
      "Folder bound12/1200"
    );
    for (String p : parts)
      Json.require(
        !p.isBlank() && p.equals(p.trim()) && !Set.of(".", "..").contains(p) && p.length() <= 100,
        "Invalid exact folder path"
      );
    return s;
  }

  static Path file(Store store) {
    Path p = store.root.resolve("folder-variables.json");
    Json.require(!Files.isSymbolicLink(p), "Folder values must not be symlink");
    return p;
  }

  static ArrayNode rows(JsonNode values) {
    Json.require(
      values.isArray() && values.size() <= 200,
      "Folder values need array,at most200rows"
    );
    Set<String> keys = new HashSet<>();
    ArrayNode out = Json.arr();
    for (JsonNode p : values) {
      Json.fields(p, Set.of("key", "value"), "folder variable");
      String key = Json.text(p, "key"),
        value = Json.text(p, "value");
      Json.require(
        p.path("key").isTextual() &&
          key.matches("[A-Za-z_][A-Za-z0-9_.-]{0,99}") &&
          !Json.sensitive(key) &&
          keys.add(key) &&
          p.path("value").isTextual() &&
          value.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 4096 &&
          !value.contains("{{"),
        "Unique ordinary literal keys/4KBvalues required;secret-like names/templates refused"
      );
      out.add(Json.obj().put("key", key).put("value", value));
    }
    return out;
  }

  static ObjectNode read(Store store) throws Exception {
    Path p = file(store);
    if (!Files.exists(p)) return Json.obj();
    JsonNode n = SchemaCheck.parse(DirectoryReadback.read(p, 1024 * 1024));
    Json.require(n.isObject() && n.size() <= 200, "Folder record bound200");
    ObjectNode out = Json.obj();
    var fields = n.fields();
    while (fields.hasNext()) {
      var e = fields.next();
      out.set(folder(e.getKey()), rows(e.getValue()));
    }
    return out;
  }

  static ObjectNode load(Store store, String path) throws Exception {
    folder(path);
    JsonNode value = read(store).get(path);
    ObjectNode out = Json.obj().put("found", value != null);
    out.set("values", value == null ? Json.arr() : value);
    return out;
  }

  static void save(Store store, String path, JsonNode values, boolean delete) throws Exception {
    folder(path);
    ArrayNode clean = delete ? Json.arr() : rows(values);
    ObjectNode all = read(store);
    if (delete) all.remove(path);
    else all.set(path, clean);
    Json.require(
      all.size() <= 200 && Json.M.writeValueAsBytes(all).length <= 1024 * 1024,
      "Folder record bound200/1MB"
    );
    Files.createDirectories(store.root);
    Path dest = file(store),
      tmp = Files.createTempFile(store.root, ".folder-vars-", ".pending");
    try {
      Store.privateFile(tmp);
      Files.write(tmp, Json.M.writeValueAsBytes(all));
      Store.force(tmp);
      Store.replace(tmp, dest);
    } finally {
      Files.deleteIfExists(tmp);
    }
  }

  static ObjectNode effective(Store store, String path) throws Exception {
    ObjectNode all = read(store),
      out = Json.obj();
    if (all.isEmpty()) return out;
    folder(path);
    String prefix = "";
    for (String part : path.split("/")) {
      prefix = prefix.isEmpty() ? part : prefix + "/" + part;
      for (JsonNode p : all.path(prefix)) out.put(Json.text(p, "key"), Json.text(p, "value"));
    }
    Json.require(out.size() <= 1000, "Inherited folder bound1000values");
    return out;
  }

  static JsonNode environment(Store store, JsonNode request, JsonNode env) throws Exception {
    JsonNode n = env.deepCopy();
    ArrayNode values = Json.arr();
    var fields = effective(store, Json.text(request, "collection")).fields();
    while (fields.hasNext()) {
      var e = fields.next();
      values.add(Json.pair(e.getKey(), e.getValue().asText()));
    }
    for (JsonNode p : env.path("values")) values.add(p.deepCopy());
    ((ObjectNode) n).set("values", values);
    return n;
  }

  static ObjectNode snapshot(Store store) throws Exception {
    return Json.obj().put("format", "intend-folder-values-v1").set("records", read(store));
  }

  static ObjectNode validateSnapshot(JsonNode snapshot) {
    Json.fields(snapshot, Set.of("format", "records"), "folder snapshot");
    Json.require(
      Json.text(snapshot, "format").equals("intend-folder-values-v1"),
      "Invalid folder snapshot format"
    );
    return validateRecords(snapshot.path("records"));
  }

  static ObjectNode validateRecords(JsonNode records) {
    Json.require(
      records.isObject() && records.size() <= 200,
      "Folder records need an object of at most200records"
    );
    ObjectNode clean = Json.obj();
    var fields = records.fields();
    while (fields.hasNext()) {
      var e = fields.next();
      clean.set(folder(e.getKey()), rows(e.getValue()));
    }
    Json.require(
      clean.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 1024 * 1024,
      "Folder records bound1MB"
    );
    return clean;
  }

  static ObjectNode previewMerge(Store store, JsonNode records) throws Exception {
    ObjectNode incoming = validateRecords(records),
      existing = read(store);
    int added = 0,
      replaced = 0,
      unchanged = 0;
    ArrayNode addedPaths = Json.arr(),
      replacedPaths = Json.arr();
    var fields = incoming.fields();
    while (fields.hasNext()) {
      var e = fields.next();
      JsonNode current = existing.get(e.getKey());
      if (current == null) {
        added++;
        Json.require(existing.size() + added <= 200, "Folder record bound200");
        addedPaths.add(e.getKey());
      } else if (!current.equals(e.getValue())) {
        replaced++;
        replacedPaths.add(e.getKey());
      } else unchanged++;
    }
    ObjectNode out = Json.obj()
      .put("added", added)
      .put("replaced", replaced)
      .put("unchanged", unchanged)
      .put("existingFolders", existing.size())
      .put("revision", revision(store));
    out.set("addedPaths", addedPaths);
    out.set("replacedPaths", replacedPaths);
    return out;
  }

  static ObjectNode importMerge(Store store, JsonNode records, String expected) throws Exception {
    ObjectNode incoming = validateRecords(records);
    Json.require(
      !expected.isEmpty() && expected.equals(revision(store)),
      "Saved folder values changed. Review import again."
    );
    ObjectNode all = read(store);
    int added = 0,
      replaced = 0,
      unchanged = 0;
    var fields = incoming.fields();
    while (fields.hasNext()) {
      var e = fields.next();
      JsonNode current = all.get(e.getKey());
      if (current == null) {
        added++;
        all.set(e.getKey(), e.getValue());
      } else if (!current.equals(e.getValue())) {
        replaced++;
        all.set(e.getKey(), e.getValue());
      } else unchanged++;
    }
    Json.require(
      all.size() <= 200 && Json.M.writeValueAsBytes(all).length <= 1024 * 1024,
      "Folder record bound200/1MB"
    );
    Files.createDirectories(store.root);
    Path dest = file(store),
      tmp = Files.createTempFile(store.root, ".folder-merge-", ".pending");
    try {
      Store.privateFile(tmp);
      Files.write(tmp, Json.M.writeValueAsBytes(all));
      Store.force(tmp);
      Store.replace(tmp, dest);
    } finally {
      Files.deleteIfExists(tmp);
    }
    return Json.obj().put("added", added).put("replaced", replaced).put("unchanged", unchanged);
  }

  static String revision(Store store) throws Exception {
    return java.util.HexFormat.of().formatHex(
      java.security.MessageDigest.getInstance("SHA-256").digest(
        Json.M.writeValueAsBytes(read(store))
      )
    );
  }

  static ObjectNode previewSnapshot(Store store, JsonNode snapshot) throws Exception {
    ObjectNode clean = validateSnapshot(snapshot),
      out = Json.obj()
        .put("revision", revision(store))
        .put("existingFolders", read(store).size())
        .put("incomingFolders", clean.size());
    out.set("snapshot", Json.obj().put("format", "intend-folder-values-v1").set("records", clean));
    return out;
  }

  static void importSnapshot(Store store, JsonNode snapshot, String expected) throws Exception {
    ObjectNode clean = validateSnapshot(snapshot);
    Json.require(
      !expected.isEmpty() && expected.equals(revision(store)),
      "Saved folder values changed. Review import again."
    );
    Files.createDirectories(store.root);
    Path dest = file(store),
      tmp = Files.createTempFile(store.root, ".folder-import-", ".pending");
    try {
      Store.privateFile(tmp);
      Files.write(tmp, Json.M.writeValueAsBytes(clean));
      Store.force(tmp);
      Store.replace(tmp, dest);
    } finally {
      Files.deleteIfExists(tmp);
    }
  }

  static ObjectNode subtree(
    Store store,
    String source,
    String target,
    String operation
  ) throws Exception {
    folder(source);
    Json.require(Set.of("rename", "delete").contains(operation), "Choose rename or delete");
    if (operation.equals("rename")) {
      folder(target);
      Json.require(
        !source.equals(target) && !target.startsWith(source + "/"),
        "Choose a different path outside the source subtree"
      );
    }
    ObjectNode before = read(store),
      after = before.deepCopy();
    List<String> names = new ArrayList<>();
    before.fieldNames().forEachRemaining(names::add);
    int count = 0;
    for (String name : names)
      if (name.equals(source) || name.startsWith(source + "/")) {
        after.remove(name);
        count++;
      }
    Json.require(count > 0, "No saved folder records in that subtree");
    if (operation.equals("rename")) for (String name : names)
      if (name.equals(source) || name.startsWith(source + "/")) {
        String next = folder(target + name.substring(source.length()));
        Json.require(!after.has(next), "Destination folder values already exist. Nothing changed.");
        after.set(next, before.path(name));
      }
    ObjectNode snapshot = Json.obj().put("format", "intend-folder-values-v1").set("records", after);
    validateSnapshot(snapshot);
    return Json.obj()
      .put("source", source)
      .put("target", operation.equals("rename") ? target : "")
      .put("operation", operation)
      .put("affectedFolders", count)
      .put("revision", revision(store))
      .set("snapshot", snapshot);
  }
}
