package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;

/** Explicit local contract associations. Specs may contain private examples, never auto-shared. */
final class ContractRecords {

  static Path path(Store store, String requestId) throws Exception {
    Json.require(!requestId.isBlank() && requestId.length() <= 200, "Request ID required");
    String key = HexFormat.of().formatHex(
      MessageDigest.getInstance("SHA-256").digest(requestId.getBytes(StandardCharsets.UTF_8))
    );
    return store.root.resolve("contracts").resolve(key + ".json");
  }

  static ObjectNode validate(JsonNode args) throws Exception {
    Json.fields(args, Set.of("requestId", "text", "path", "method"), "contract association");
    String request = Json.text(args, "requestId"),
      text = Json.text(args, "text"),
      path = Json.text(args, "path"),
      method = Json.text(args, "method");
    Json.require(!request.isBlank() && request.length() <= 200, "Invalid request ID");
    var ops = OpenApiContract.operations(text);
    boolean found = false;
    for (JsonNode op : ops.path("operations"))
      if (Json.text(op, "path").equals(path) && Json.text(op, "method").equals(method)) found =
        true;
    Json.require(found, "Selected operation missing");
    return ((ObjectNode) args).deepCopy();
  }

  static ObjectNode save(Store store, JsonNode args) throws Exception {
    ObjectNode data = validate(args);
    Path file = path(store, Json.text(data, "requestId")),
      dir = file.getParent();
    Files.createDirectories(dir);
    Json.require(
      !Files.isSymbolicLink(dir) && !Files.isSymbolicLink(file),
      "Contract path must not be symlink"
    );
    try (var files = Files.list(dir)) {
      Json.require(
        Files.exists(file) ||
          files.filter(p -> p.getFileName().toString().endsWith(".json")).count() < 100,
        "Contract association limit100"
      );
    }
    byte[] bytes = Json.M.writeValueAsBytes(data);
    Json.require(bytes.length <= 2 * 1024 * 1024, "Association exceeds2MB");
    Path temp = Files.createTempFile(dir, ".contract-", ".pending");
    try {
      Store.privateFile(temp);
      Files.write(temp, bytes, StandardOpenOption.TRUNCATE_EXISTING);
      Store.force(temp);
      Store.replace(temp, file);
    } finally {
      Files.deleteIfExists(temp);
    }
    return Json.obj().put(
      "message",
      "Contract saved locally for this request. Specs may contain private examples. No request/model call."
    );
  }

  static JsonNode load(Store store, String request) throws Exception {
    Path file = path(store, request);
    Json.require(
      !Files.isSymbolicLink(file.getParent()) && !Files.isSymbolicLink(file),
      "Contract path must not be symlink"
    );
    if (!Files.exists(file)) return Json.obj().put("found", false);
    Json.require(Files.size(file) <= 2 * 1024 * 1024, "Saved association exceeds2MB");
    JsonNode data = Json.M.readTree(Files.readAllBytes(file));
    validate(data);
    Json.require(
      Json.text(data, "requestId").equals(request),
      "Saved request association mismatch"
    );
    return Json.obj().put("found", true).set("association", data);
  }

  static void delete(Store store, String request) throws Exception {
    Path file = path(store, request);
    Json.require(
      !Files.isSymbolicLink(file.getParent()) && !Files.isSymbolicLink(file),
      "Contract path must not be symlink"
    );
    Files.deleteIfExists(file);
  }
}
