package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.util.*;

final class AccountSource {

  static ObjectNode save(Store store, SourceView source, JsonNode result) throws Exception {
    Json.require(
      result.path("files").isArray() &&
        result.path("files").size() > 0 &&
        result.path("files").size() <= 20,
      "Invalid selected source result"
    );
    Path base = store.root.resolve("account-source");
    Files.createDirectories(base);
    List<Path> old = new ArrayList<>();
    try (var stream = Files.list(base)) {
      stream
        .filter(
          p ->
            Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS) &&
            p.getFileName().toString().startsWith("source-")
        )
        .forEach(old::add);
    }
    old.sort(Comparator.comparing(Path::toString));
    while (old.size() >= 4) GitImport.delete(old.remove(0));
    Path dir = Files.createTempDirectory(base, "source-");
    boolean keep = false;
    long total = 0;
    Set<String> seen = new HashSet<>();
    try {
      for (JsonNode file : result.path("files")) {
        String relative = Json.text(file, "path");
        Json.require(
          relative.length() <= 500 &&
            !relative.startsWith("/") &&
            !relative.contains("\\") &&
            Arrays.stream(relative.split("/", -1)).noneMatch(
              p ->
                p.isEmpty() ||
                p.equals(".") ||
                p.equals("..") ||
                p.startsWith(".") ||
                Set.of("node_modules", "target", "dist", "build", "vendor", "__pycache__").contains(
                  p
                )
            ) &&
            relative.split("/").length <= 12 &&
            SourceView.permitted(Path.of(relative)) &&
            (relative.endsWith(".java") || relative.endsWith(".py")) &&
            seen.add(relative),
          "Unsafe selected source path"
        );
        String encoded = Json.text(file, "base64");
        Json.require(encoded.length() <= 180000, "Source encoded bound exceeded");
        byte[] bytes = Base64.getDecoder().decode(encoded);
        Json.require(
          bytes.length <= 128 * 1024 && (total += bytes.length) <= 512 * 1024,
          "Source bytes exceed selection bounds"
        );
        StandardCharsets.UTF_8.newDecoder()
          .onMalformedInput(CodingErrorAction.REPORT)
          .decode(java.nio.ByteBuffer.wrap(bytes));
        Json.require(
          new String(bytes, StandardCharsets.UTF_8).indexOf('\0') < 0,
          "Binary source refused"
        );
        Path p = dir.resolve(relative).normalize();
        Json.require(p.startsWith(dir), "Source path escaped");
        Files.createDirectories(p.getParent());
        Files.write(p, bytes, StandardOpenOption.CREATE_NEW);
        Store.privateFile(p);
      }
      ObjectNode opened = source.open(dir.toString());
      opened
        .put("repository", Json.text(result, "repository"))
        .put("commit", Json.text(result, "commit"))
        .put("managedReadOnlyCopy", true)
        .put(
          "notice",
          "Selected Java/Python source copied read-only. Not full repository clone. Nothing executed or sent to AI."
        );
      keep = true;
      return opened;
    } finally {
      if (!keep) GitImport.delete(dir);
    }
  }
}
