package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;

/** Explicit local reviewed text records. Loading never resumes a model conversation. */
final class ConversationRecords {

  static Path folder(Store store) {
    return store.root.resolve("assistant-records");
  }

  static ObjectNode save(Store store, JsonNode input) throws Exception {
    Json.fields(input, Set.of("title", "prompt", "answer"), "conversation record");
    String title = Json.text(input, "title"),
      prompt = Json.text(input, "prompt"),
      answer = Json.text(input, "answer");
    Json.require(
      !title.isBlank() &&
        title.length() <= 200 &&
        prompt.length() <= 10000 &&
        answer.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 256 * 1024,
      "Conversation record exceeds bounds"
    );
    Path dir = folder(store);
    Files.createDirectories(dir);
    Json.require(
      list(store).size() < 100,
      "100 conversation records already saved;delete one first"
    );
    String id = UUID.randomUUID().toString();
    ObjectNode data = Json.obj()
      .put("id", id)
      .put("title", title)
      .put("prompt", prompt)
      .put("answer", answer)
      .put("savedAt", System.currentTimeMillis());
    Store.atomicMeta(dir.resolve(id + ".json"), data);
    return data;
  }

  static Path path(Store store, String id) {
    Json.require(UUID.fromString(id).toString().equals(id), "Invalid record ID");
    return folder(store).resolve(id + ".json");
  }

  static JsonNode read(Store store, String id) throws Exception {
    Path p = path(store, id);
    Json.require(
      !Files.isSymbolicLink(p) && Files.isRegularFile(p) && Files.size(p) <= 300 * 1024,
      "Missing or oversized record"
    );
    JsonNode data = Json.M.readTree(Files.readAllBytes(p));
    Json.require(Json.text(data, "id").equals(id), "Record identity mismatch");
    return data;
  }

  static ArrayNode list(Store store) throws Exception {
    ArrayNode a = Json.arr();
    Path dir = folder(store);
    if (Files.isDirectory(dir)) try (var stream = Files.list(dir)) {
      for (Path p : stream.sorted().limit(101).toList()) {
        String name = p.getFileName().toString();
        if (!name.endsWith(".json")) continue;
        String id = name.substring(0, name.length() - 5);
        try {
          JsonNode r = read(store, id);
          a.add(
            Json.obj()
              .put("id", id)
              .put("title", Json.text(r, "title"))
              .put("savedAt", r.path("savedAt").asLong())
          );
        } catch (Exception ignored) {}
      }
    }
    return a;
  }

  static void delete(Store store, String id) throws Exception {
    Files.delete(path(store, id));
    Store.forceDirectory(folder(store));
  }
}
