package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

/** Explicit owner-selected data export, never invokes Git, uploads, follows links or removes user files. */
final class DirectoryMirror {

  static final String MARKER = "intend-directory-v1";

  static ObjectNode portable(JsonNode workspace) {
    ObjectNode out = (ObjectNode) Json.clean(workspace);
    out.remove("extensions");
    for (JsonNode r : out.path("requests")) {
      ObjectNode request = (ObjectNode) r;
      if (request.path("auth").isObject()) ((ObjectNode) request.path("auth")).put("claims", "{}");
      request
        .put("body", "")
        .put("variables", "{}")
        .put("notes", "")
        .put("url", Json.safeUrl(Json.text(r, "url")));
      request.set("captures", Json.arr());
    }
    return out;
  }

  static Path directory(String raw) throws IOException {
    Json.require(!raw.isBlank() && raw.length() <= 4096, "Choose a local absolute directory path");
    Path p = Path.of(raw);
    Json.require(p.isAbsolute(), "Directory path must be absolute");
    p = p.normalize();
    Path parent = p.getParent();
    Json.require(
      parent != null && Files.isDirectory(parent, LinkOption.NOFOLLOW_LINKS),
      "Parent directory must already exist"
    );
    for (Path current = p; current != null; current = current.getParent()) Json.require(
      !Files.isSymbolicLink(current),
      "Symbolic-link paths are not accepted for directory export"
    );
    Json.require(
      !Files.exists(p) || Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS),
      "Export destination is not a directory"
    );
    return p;
  }

  static ObjectNode preview(JsonNode workspace, String raw) throws Exception {
    Json.validateWorkspace(workspace);
    Path p = directory(raw);
    String revision = revision(workspace);
    if (Files.exists(p)) {
      try (var files = Files.list(p)) {
        Json.require(
          files.findAny().isEmpty(),
          "Choose a new or empty directory. Existing files are never replaced or deleted."
        );
      }
    }
    return Json.obj()
      .put("path", p.toString())
      .put("revision", revision)
      .put("requests", workspace.path("requests").size())
      .put(
        "privacy",
        "Secrets, bodies, notes, GraphQL variables, captures and URL queries omitted. Paths and ordinary values may still be private. No Git command, sync or upload."
      );
  }

  static String revision(JsonNode workspace) throws Exception {
    return HexFormat.of().formatHex(
      MessageDigest.getInstance("SHA-256").digest(Json.M.writeValueAsBytes(portable(workspace)))
    );
  }

  static ObjectNode export(JsonNode workspace, String raw, String expected) throws Exception {
    ObjectNode review = preview(workspace, raw);
    Json.require(
      Json.text(review, "revision").equals(expected),
      "Workspace changed after directory review. Review again."
    );
    Path dest = directory(raw),
      stage = Files.createTempDirectory(dest.getParent(), ".intend-export-");
    boolean moved = false;
    try {
      ObjectNode clean = portable(workspace);
      write(stage.resolve("workspace.json"), clean);
      write(
        stage.resolve("intend-directory.json"),
        Json.obj().put("format", MARKER).put("revision", expected)
      );
      for (JsonNode r : clean.path("requests")) {
        String collection = Json.text(r, "collection");
        Path folder = stage.resolve("requests");
        for (String part : collection.split("/")) folder = folder.resolve(slug(part));
        Files.createDirectories(folder);
        String id = Json.text(r, "id");
        String hash = HexFormat.of()
          .formatHex(
            MessageDigest.getInstance("SHA-256").digest(id.getBytes(StandardCharsets.UTF_8))
          )
          .substring(0, 16);
        write(folder.resolve(slug(Json.text(r, "name")) + "-" + hash + ".json"), r);
      }
      Files.writeString(
        stage.resolve("README.md"),
        "# INTEND directory export\n\nImport workspace.json to open the reviewed snapshot. requests/ is a readable folder mirror for Git diffs. Do not commit private values without review. This is a manual snapshot, not automatic two-way sync. No credentials, response bodies or uploads are included.\n"
      );
      Store.privateFile(stage.resolve("README.md"));
      // If another process populates the destination after review, directory move fails instead of replacing it.
      if (Files.exists(dest)) {
        try (var children = Files.list(dest)) {
          Json.require(children.findAny().isEmpty(), "Destination changed after review");
        }
        Files.delete(dest);
      }
      Files.move(stage, dest);
      moved = true;
      return review
        .put("written", true)
        .put(
          "message",
          "Reviewed directory snapshot created. No Git commit, push or sync was performed."
        );
    } finally {
      if (!moved && Files.exists(stage)) try (var walk = Files.walk(stage)) {
        for (Path path : walk.sorted(Comparator.reverseOrder()).toList())
          Files.deleteIfExists(path);
      }
    }
  }

  static String slug(String value) {
    String s = value.replaceAll("[^A-Za-z0-9._-]", "-").replaceAll("^[.]+", "");
    if (s.isBlank()) s = "folder";
    return s.substring(0, Math.min(70, s.length()));
  }

  static void write(Path p, JsonNode data) throws IOException {
    Files.write(
      p,
      Json.M.writerWithDefaultPrettyPrinter().writeValueAsBytes(data),
      StandardOpenOption.CREATE_NEW
    );
    Store.privateFile(p);
  }
}
