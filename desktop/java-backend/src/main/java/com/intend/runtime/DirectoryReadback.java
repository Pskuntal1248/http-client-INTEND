package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.*;
import java.nio.channels.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.util.*;

/** Explicit read-only workspace.json readback. Never interprets scripts or imports automatically. */
final class DirectoryReadback {

  static String read(Path path, int limit) throws Exception {
    Json.require(
      Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS) && !Files.isSymbolicLink(path),
      "Required plain regular file missing;symlinks refused"
    );
    try (
      var in = Files.newByteChannel(
        path,
        Set.of(StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS)
      )
    ) {
      Json.require(in.size() <= limit, "Directory file exceeds read bound");
      ByteBuffer b = ByteBuffer.allocate(limit + 1);
      while (in.read(b) > 0) {}
      Json.require(b.position() <= limit, "Directory file grew past bound");
      b.flip();
      return StandardCharsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT)
        .decode(b)
        .toString();
    }
  }

  static ObjectNode preview(String raw) throws Exception {
    Path dir = DirectoryMirror.directory(raw);
    Json.require(Files.isDirectory(dir, LinkOption.NOFOLLOW_LINKS), "Directory snapshot not found");
    JsonNode marker = SchemaCheck.parse(read(dir.resolve("intend-directory.json"), 4096));
    Json.fields(marker, Set.of("format", "revision"), "Directory marker");
    Json.require(
      Json.text(marker, "format").equals(DirectoryMirror.MARKER) &&
        Json.text(marker, "revision").matches("[0-9a-f]{64}"),
      "Unsupported/invalid INTEND directory marker"
    );
    JsonNode workspace = SchemaCheck.parse(read(dir.resolve("workspace.json"), 4 * 1024 * 1024));
    Json.validateWorkspace(workspace);
    Json.require(workspace.path("requests").size() <= 1000, "Directory readback request limit1000");
    ObjectNode clean = (ObjectNode) Json.clean(workspace);
    Json.require(
      Json.M.writeValueAsBytes(clean).length <= 4 * 1024 * 1024,
      "Directory preview exceeds4MB"
    );
    ObjectNode result = Json.obj()
      .put("path", dir.toString())
      .put("requests", clean.path("requests").size())
      .put(
        "changedSinceExport",
        !DirectoryMirror.revision(workspace).equals(Json.text(marker, "revision"))
      )
      .put(
        "note",
        "Read-only workspace.json snapshot,not automatic import/sync. requests/ mirrors ignored;folder edits are not reconciled. Marker is a format indicator,not authentication/signature. Local content is untrusted data;review full import before applying. Named secrets scrubbed;ordinary bodies/values may be private. No source file changed or request sent."
      );
    result.set("workspace", clean);
    return result;
  }

  static ObjectNode mirrors(String raw) throws Exception {
    ObjectNode baseline = preview(raw);
    Path dir = DirectoryMirror.directory(raw),
      root = dir.resolve("requests");
    Json.require(
      Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS) && !Files.isSymbolicLink(root),
      "Plain requests mirror folder required"
    );
    ObjectNode workspace = (ObjectNode) baseline.path("workspace").deepCopy();
    Map<String, JsonNode> byId = new LinkedHashMap<>();
    for (JsonNode r : workspace.path("requests")) byId.put(Json.text(r, "id"), r);
    Set<String> seen = new HashSet<>();
    long bytes = 0;
    int changed = 0,
      added = 0,
      files = 0,
      entries = 0;
    try (var walk = Files.walk(root, 16)) {
      var it = walk.iterator();
      while (it.hasNext()) {
        Path path = it.next();
        Json.require(++entries <= 3000, "Mirror tree exceeds3000entries");
        Json.require(!Files.isSymbolicLink(path), "Mirror symlinks refused");
        if (Files.isDirectory(path, LinkOption.NOFOLLOW_LINKS)) {
          Json.require(root.relativize(path).getNameCount() <= 14, "Mirror folder depth exceeds14");
          continue;
        }
        Json.require(
          Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS) &&
            path.getFileName().toString().endsWith(".json"),
          "Mirror accepts plain JSON request files only"
        );
        Json.require(++files <= 1000, "Mirror file limit1000");
        String text = read(path, 1024 * 1024);
        bytes += text.getBytes(StandardCharsets.UTF_8).length;
        Json.require(bytes <= 4 * 1024 * 1024, "Mirror total exceeds4MB");
        JsonNode request = SchemaCheck.parse(text);
        Json.validateRequest(request);
        String id = Json.text(request, "id");
        Json.require(seen.add(id), "Duplicate mirror request ID");
        JsonNode clean = Json.clean(request);
        JsonNode existing = byId.get(id);
        if (existing == null) added++;
        else if (!existing.equals(clean)) changed++;
        byId.put(id, clean);
      }
    }
    Json.require(files > 0, "No mirror JSON requests found");
    Json.require(byId.size() <= 1000, "Combined directory request limit1000");
    ArrayNode requests = Json.arr();
    byId.values().forEach(requests::add);
    workspace.set("requests", requests);
    Json.validateWorkspace(workspace);
    Json.require(
      Json.M.writeValueAsBytes(workspace).length <= 4 * 1024 * 1024,
      "Combined mirror preview exceeds4MB"
    );
    ObjectNode result = Json.obj()
      .put("path", dir.toString())
      .put("files", files)
      .put("changed", changed)
      .put("added", added)
      .put("retainedWithoutMirror", workspace.path("requests").size() - seen.size())
      .put(
        "note",
        "Read-only request mirror reconciliation by exact ID. Missing mirrors retain baseline requests;no deletion. Folder/name fields come from JSON,not disk paths. Workspace environments retained. Review import and optional exact folder/name/protocol merge;renamed identities may add copies. Named secrets scrubbed but ordinary bodies/values may be private. No files changed or requests sent. Marker is not authentication."
      );
    result.set("workspace", workspace);
    return result;
  }
}
