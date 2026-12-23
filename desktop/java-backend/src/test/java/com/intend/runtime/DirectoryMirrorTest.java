package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class DirectoryMirrorTest {

  @TempDir
  Path temp;

  @Test
  void exportsReviewedSnapshotWithoutTouchingExistingFiles() throws Exception {
    ObjectNode w = Json.empty();
    Path dest = temp.resolve("mirror");
    ObjectNode preview = DirectoryMirror.preview(w, dest.toString());
    assertFalse(Files.exists(dest));
    DirectoryMirror.export(w, dest.toString(), Json.text(preview, "revision"));
    assertTrue(Files.exists(dest.resolve("workspace.json")));
    assertEquals(
      "intend-directory-v1",
      Json.parse(Files.readString(dest.resolve("intend-directory.json")))
        .path("format")
        .asText()
    );
    assertThrows(Exception.class, () -> DirectoryMirror.preview(w, dest.toString()));
  }

  @Test
  void rejectsStaleReviewAndLinks() throws Exception {
    ObjectNode w = Json.empty();
    Path dest = temp.resolve("mirror");
    String revision = Json.text(DirectoryMirror.preview(w, dest.toString()), "revision");
    w.put("name", "Changed");
    assertThrows(Exception.class, () -> DirectoryMirror.export(w, dest.toString(), revision));
    assertFalse(Files.exists(dest));
    Path target = temp.resolve("real");
    Files.createDirectory(target);
    Path link = temp.resolve("link");
    try {
      Files.createSymbolicLink(link, target);
      assertThrows(Exception.class, () ->
        DirectoryMirror.preview(w, link.resolve("child").toString())
      );
    } catch (UnsupportedOperationException ignored) {}
    assertThrows(Exception.class, () -> DirectoryMirror.preview(w, "relative"));
  }

  @Test
  void sanitizesSecretsAndPathTraversal() throws Exception {
    ObjectNode w = Json.empty(),
      r = Json.obj()
        .put("id", "../id")
        .put("name", "../../name")
        .put("collection", "../../bad")
        .put("protocol", "http")
        .put("method", "GET")
        .put("url", "https://example.com/path?secret=PRIVATE")
        .put("body", "PRIVATE")
        .put("variables", "PRIVATE")
        .put("notes", "PRIVATE");
    for (String k : new String[] { "headers", "params", "captures", "assertions" })
      r.set(k, Json.arr());
    r.set("auth", Json.obj().put("kind", "bearer").put("secret", "PRIVATE"));
    ((ArrayNode) w.path("requests")).add(r);
    Path dest = temp.resolve("mirror");
    DirectoryMirror.export(w, dest.toString(), DirectoryMirror.revision(w));
    try (var paths = Files.walk(dest)) {
      for (Path p : paths.filter(Files::isRegularFile).toList())
        assertFalse(Files.readString(p).contains("PRIVATE"));
    }
    assertFalse(Files.exists(temp.resolve("bad")));
  }
}
