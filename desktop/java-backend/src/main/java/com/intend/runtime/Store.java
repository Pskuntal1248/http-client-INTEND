package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.*;

final class Store {

  final Path root;

  Store(Path root) {
    this.root = root;
  }

  synchronized ObjectNode load() throws IOException {
    Path p = root.resolve("workspace-v3.json");
    if (!Files.exists(p)) {
      Json.require(
        !Files.exists(root.resolve("workspace-v3.previous.json")),
        "Primary workspace missing but backup exists. Restore the backup before saving."
      );
      return Json.empty();
    }
    Json.require(Files.size(p) <= 20L * 1024 * 1024, "Workspace exceeds 20 MB");
    JsonNode w = Json.M.readTree(Files.readAllBytes(p));
    Json.validateWorkspace(w);
    for (JsonNode r : w.path("requests")) if (!r.has("notes")) ((ObjectNode) r).put("notes", "");
    return (ObjectNode) w;
  }

  synchronized void save(JsonNode w) throws IOException {
    Json.validateWorkspace(w);
    byte[] bytes = Json.M.writerWithDefaultPrettyPrinter().writeValueAsBytes(Json.clean(w));
    Json.require(bytes.length <= 20 * 1024 * 1024, "Workspace exceeds 20 MB. Nothing saved.");
    Files.createDirectories(root);
    Path primary = root.resolve("workspace-v3.json"),
      previous = root.resolve("workspace-v3.previous.json"),
      pending = root.resolve("workspace-v3.pending.json");
    load(); // Fail closed on corrupt or missing-primary-with-backup. Never replace recovery evidence.
    if (Files.exists(primary)) {
      Path stagedBackup = Files.createTempFile(root, ".intend-backup-", ".pending");
      try {
        privateFile(stagedBackup);
        Files.copy(primary, stagedBackup, StandardCopyOption.REPLACE_EXISTING);
        force(stagedBackup);
        replace(stagedBackup, previous);
      } finally {
        Files.deleteIfExists(stagedBackup);
      }
    }
    try (
      FileChannel ch = FileChannel.open(
        pending,
        StandardOpenOption.WRITE,
        StandardOpenOption.CREATE,
        StandardOpenOption.TRUNCATE_EXISTING
      )
    ) {
      privateFile(pending);
      ByteBuffer buffer = ByteBuffer.wrap(bytes);
      while (buffer.hasRemaining()) ch.write(buffer);
      ch.force(true);
    }
    try {
      Files.move(
        pending,
        primary,
        StandardCopyOption.REPLACE_EXISTING,
        StandardCopyOption.ATOMIC_MOVE
      );
    } catch (AtomicMoveNotSupportedException e) {
      Files.move(pending, primary, StandardCopyOption.REPLACE_EXISTING);
    }
    privateFile(primary);
    forceDirectory(root);
  }

  static void force(Path path) throws IOException {
    try (FileChannel channel = FileChannel.open(path, StandardOpenOption.WRITE)) {
      channel.force(true);
    }
  }

  static void forceDirectory(Path path) throws IOException {
    try (FileChannel channel = FileChannel.open(path, StandardOpenOption.READ)) {
      channel.force(true);
    } catch (AccessDeniedException | UnsupportedOperationException ignored) {
      /* Directory fsync is not supported on every target, including Windows. */
    }
  }

  static void replace(Path from, Path to) throws IOException {
    try {
      Files.move(from, to, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    } catch (AtomicMoveNotSupportedException e) {
      Files.move(from, to, StandardCopyOption.REPLACE_EXISTING);
    }
    forceDirectory(to.getParent());
  }

  static void privateFile(Path p) throws IOException {
    try {
      Files.setPosixFilePermissions(p, PosixFilePermissions.fromString("rw-------"));
    } catch (UnsupportedOperationException ignored) {
      /* Windows uses inherited user ACLs. No world-readable chmod fallback. */
    }
  }

  Store project(String id) throws IOException {
    if (id.equals("default")) return this;
    Json.require(UUID.fromString(id).toString().equals(id), "Invalid project ID");
    Path p = root.resolve("projects").resolve(id);
    Json.require(Files.isRegularFile(p.resolve("project.json")), "Unknown project");
    return new Store(p);
  }

  synchronized ArrayNode projects() throws IOException {
    ArrayNode a = Json.arr();
    String name;
    try {
      name = Json.text(load(), "name");
    } catch (Exception e) {
      name = "My workspace (recovery needed)";
    }
    a.add(
      Json.obj()
        .put("id", "default")
        .put("name", name)
        .put("description", "Original local workspace")
    );
    Path p = root.resolve("projects");
    if (Files.isDirectory(p)) try (var stream = Files.list(p)) {
      for (Path d : stream.sorted().toList()) {
        try {
          UUID.fromString(d.getFileName().toString());
        } catch (Exception e) {
          continue;
        }
        Path f = d.resolve("project.json");
        if (!Files.isRegularFile(f)) continue;
        Json.require(Files.size(f) < 8192, "Project metadata too large");
        JsonNode meta = Json.M.readTree(Files.readAllBytes(f));
        Json.require(
          Json.text(meta, "id").equals(d.getFileName().toString()),
          "Project ID mismatch"
        );
        a.add(meta);
      }
    }
    return a;
  }

  synchronized ObjectNode create(String name, String desc) throws IOException {
    validateMetadata(name, desc);
    String id = UUID.randomUUID().toString();
    Store s = new Store(root.resolve("projects").resolve(id));
    ObjectNode w = Json.empty().put("name", name.trim());
    s.save(w);
    ObjectNode meta = Json.obj().put("id", id).put("name", name.trim()).put("description", desc);
    atomicMeta(s.root.resolve("project.json"), meta);
    return meta;
  }

  synchronized void rename(String id, String name, String desc) throws IOException {
    Json.require(!id.equals("default"), "Rename original workspace through Workspace settings");
    validateMetadata(name, desc);
    Store s = project(id);
    ObjectNode w = s.load().put("name", name.trim());
    s.save(w);
    atomicMeta(
      s.root.resolve("project.json"),
      Json.obj().put("id", id).put("name", name.trim()).put("description", desc)
    );
  }

  static void validateMetadata(String name, String desc) {
    Json.require(
      !name.isBlank() && name.length() <= 100 && desc.length() <= 1000,
      "Project name/description too long or empty"
    );
  }

  static void atomicMeta(Path p, JsonNode n) throws IOException {
    Path temp = Files.createTempFile(p.getParent(), ".intend-meta-", ".pending");
    try {
      privateFile(temp);
      Files.write(temp, Json.M.writeValueAsBytes(n), StandardOpenOption.TRUNCATE_EXISTING);
      force(temp);
      replace(temp, p);
    } finally {
      Files.deleteIfExists(temp);
    }
  }
}
