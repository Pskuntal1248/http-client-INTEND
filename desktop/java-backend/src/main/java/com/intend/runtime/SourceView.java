package com.intend.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.nio.file.attribute.*;
import java.util.*;

/** Explicit local read-only source view. Opaque per-session file capabilities, no provider access. */
final class SourceView {

  final Map<String, Path> files = new HashMap<>();
  boolean inventoryBounded;
  ObjectNode treeReview;
  Map<String, String> reviewedHashes = new LinkedHashMap<>();
  Path root;
  String rootKey;
  static final Set<String> EXT = Set.of(
    "java",
    "py",
    "ts",
    "tsx",
    "js",
    "jsx",
    "json",
    "yaml",
    "yml",
    "md",
    "txt",
    "html",
    "css",
    "xml",
    "toml",
    "rs",
    "go",
    "c",
    "h",
    "cpp",
    "sql",
    "graphql",
    "proto",
    "sh"
  );

  static boolean permitted(Path p) {
    String name = p.getFileName().toString().toLowerCase(Locale.ROOT);
    if (
      name.startsWith(".") ||
      name.matches(".*(secret|credential|password|token|private.key|id_rsa).*")
    ) return false;
    int dot = name.lastIndexOf('.');
    return dot >= 0 && EXT.contains(name.substring(dot + 1));
  }

  synchronized ObjectNode open(String path) throws Exception {
    close();
    Json.require(path.length() <= 4096 && !path.isBlank(), "Choose an absolute source folder");
    Path requested = Path.of(path);
    Json.require(requested.isAbsolute(), "Source folder must be absolute");
    root = requested.toRealPath();
    Json.require(
      Files.isDirectory(root) && !Files.isSymbolicLink(requested),
      "Choose a real source folder"
    );
    rootKey = UUID.randomUUID().toString();
    ArrayNode entries = Json.arr();
    int[] visited = { 0 };
    Files.walkFileTree(
      root,
      EnumSet.noneOf(FileVisitOption.class),
      12,
      new SimpleFileVisitor<Path>() {
        public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes a) {
          if (++visited[0] > 10000) return FileVisitResult.TERMINATE;
          String n = dir.getFileName().toString();
          return !dir.equals(root) &&
            (n.startsWith(".") ||
              Set.of("node_modules", "target", "dist", "build", "vendor", "__pycache__").contains(
                n
              ))
            ? FileVisitResult.SKIP_SUBTREE
            : FileVisitResult.CONTINUE;
        }

        public FileVisitResult visitFile(Path p, BasicFileAttributes a) {
          if (++visited[0] > 10000 || entries.size() >= 2000) return FileVisitResult.TERMINATE;
          if (a.isRegularFile() && !a.isSymbolicLink() && a.size() <= 256 * 1024 && permitted(p)) {
            String id = UUID.randomUUID().toString();
            files.put(id, p);
            entries.add(
              Json.obj()
                .put("id", id)
                .put("name", root.relativize(p).toString().replace('\\', '/'))
                .put("bytes", a.size())
            );
          }
          return FileVisitResult.CONTINUE;
        }

        public FileVisitResult visitFileFailed(Path p, IOException e) {
          return FileVisitResult.CONTINUE;
        }
      }
    );
    inventoryBounded = visited[0] > 10000 || entries.size() >= 2000;
    return Json.obj()
      .put("rootId", rootKey)
      .put("name", root.getFileName().toString())
      .put("bounded", visited[0] > 10000 || entries.size() >= 2000)
      .set("files", entries);
  }

  synchronized ObjectNode read(String rootId, String id) throws Exception {
    Json.require(
      root != null && rootKey.equals(rootId) && files.containsKey(id),
      "Stale or unknown source file"
    );
    Path p = files.get(id);
    Path real = p.toRealPath();
    Json.require(
      real.startsWith(root) &&
        real.equals(p) &&
        !Files.isSymbolicLink(p) &&
        Files.isRegularFile(p) &&
        Files.size(p) <= 256 * 1024 &&
        permitted(p),
      "Source file changed or unsafe"
    );
    byte[] bytes;
    try (
      var channel = java.nio.channels.FileChannel.open(
        p,
        StandardOpenOption.READ,
        LinkOption.NOFOLLOW_LINKS
      )
    ) {
      Json.require(channel.size() <= 256 * 1024, "Source file exceeds256KB");
      var buffer = java.nio.ByteBuffer.allocate(256 * 1024 + 1);
      while (buffer.hasRemaining() && channel.read(buffer) != -1) {}
      bytes = Arrays.copyOf(buffer.array(), buffer.position());
    }
    Json.require(p.toRealPath().equals(real), "Source changed during read");
    Json.require(bytes.length <= 256 * 1024, "Source file exceeds256KB");
    String text = StandardCharsets.UTF_8.newDecoder()
      .onMalformedInput(CodingErrorAction.REPORT)
      .decode(java.nio.ByteBuffer.wrap(bytes))
      .toString();
    Json.require(text.indexOf(0) < 0, "Binary file refused");
    return Json.obj()
      .put("id", id)
      .put("name", root.relativize(p).toString().replace('\\', '/'))
      .put("text", text);
  }

  synchronized ObjectNode prepareTree(String rootId) throws Exception {
    Json.require(root != null && rootKey.equals(rootId), "Stale or unknown source folder");
    treeReview = null;
    reviewedHashes.clear();
    ArrayNode selected = Json.arr(),
      omitted = Json.arr();
    List<Map.Entry<String, Path>> sorted = new ArrayList<>(files.entrySet());
    sorted.sort(
      Comparator.comparing(e -> root.relativize(e.getValue()).toString().replace('\\', '/'))
    );
    int bytes = 0,
      eligible = 0;
    for (var entry : sorted) {
      Path p = entry.getValue();
      if (!p.getFileName().toString().toLowerCase(Locale.ROOT).matches(".*\\.(py|java)")) continue;
      eligible++;
      JsonNode f = read(rootId, entry.getKey());
      int size = Json.text(f, "text").getBytes(StandardCharsets.UTF_8).length;
      String reason =
        size > 65536
          ? "file-over64KiB"
          : selected.size() >= 48
            ? "file-count48"
            : bytes + size > 900000
              ? "aggregate-input-budget"
              : null;
      if (reason != null) {
        omitted.add(Json.obj().put("name", Json.text(f, "name")).put("reason", reason));
        continue;
      }
      bytes += size;
      String hash = java.util.HexFormat.of().formatHex(
        java.security.MessageDigest.getInstance("SHA-256").digest(
          Json.text(f, "text").getBytes(StandardCharsets.UTF_8)
        )
      );
      reviewedHashes.put(entry.getKey(), hash);
      selected.add(
        Json.obj()
          .put("id", entry.getKey())
          .put("name", Json.text(f, "name"))
          .put("bytes", size)
          .put("sha256", hash)
      );
    }
    treeReview = Json.obj()
      .put("ticket", UUID.randomUUID().toString())
      .put("rootId", rootId)
      .put("expiresAt", System.currentTimeMillis() + 120000)
      .put("eligibleSourceFiles", eligible)
      .put("inventoryBounded", inventoryBounded)
      .put("selectedBytes", bytes)
      .put(
        "notice",
        "Exact eligible inventory selection in filename order. Hidden/filtered/oversized files and directory scan limits remain outside coverage. Reads are not an atomic repository snapshot. Reopen folder to discover new files. Analysis is local static literals,no code execution/network/model. Filenames/paths may be private."
      );
    treeReview.set("selected", selected);
    treeReview.set("omitted", omitted);
    return treeReview.deepCopy();
  }

  synchronized JsonNode analyzeTree(String rootId) throws Exception {
    return analyzeReviewed(rootId, Json.text(prepareTree(rootId), "ticket"));
  }

  synchronized JsonNode analyzeReviewed(String rootId, String ticket) throws Exception {
    Json.require(
      root != null &&
        rootKey.equals(rootId) &&
        treeReview != null &&
        Json.text(treeReview, "ticket").equals(ticket) &&
        treeReview.path("expiresAt").asLong() > System.currentTimeMillis(),
      "Review current source selection first"
    );
    ObjectNode review = treeReview;
    treeReview = null;
    ArrayNode batch = Json.arr();
    for (var entry : reviewedHashes.entrySet()) {
      JsonNode f = read(rootId, entry.getKey());
      String hash = java.util.HexFormat.of().formatHex(
        java.security.MessageDigest.getInstance("SHA-256").digest(
          Json.text(f, "text").getBytes(StandardCharsets.UTF_8)
        )
      );
      Json.require(
        hash.equals(entry.getValue()),
        "Source changed after selection review. Review again;no analysis performed."
      );
      batch.add(Json.obj().put("name", Json.text(f, "name")).put("text", Json.text(f, "text")));
    }
    reviewedHashes.clear();
    ObjectNode result = (ObjectNode) PythonSource.analyzeTree(batch);
    review.remove(List.of("ticket", "expiresAt", "rootId"));
    result.set("selectionCoverage", review);
    return result;
  }

  synchronized void close() {
    treeReview = null;
    reviewedHashes.clear();
    inventoryBounded = false;
    files.clear();
    root = null;
    rootKey = null;
  }
}
