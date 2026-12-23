package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class DirectoryReadbackTest {

  @TempDir
  Path temp;

  @Test
  void exactReadbackChangedWarningAndReadOnly() throws Exception {
    var w = Json.empty();
    Path dir = temp.resolve("snapshot");
    DirectoryMirror.export(w, dir.toString(), DirectoryMirror.revision(w));
    byte[] before = Files.readAllBytes(dir.resolve("workspace.json"));
    var result = DirectoryReadback.preview(dir.toString());
    assertFalse(result.path("changedSinceExport").asBoolean());
    assertEquals(w.path("name"), result.path("workspace").path("name"));
    assertArrayEquals(before, Files.readAllBytes(dir.resolve("workspace.json")));
    w.put("name", "edited snapshot");
    Files.writeString(dir.resolve("workspace.json"), w.toString());
    assertTrue(DirectoryReadback.preview(dir.toString()).path("changedSinceExport").asBoolean());
    Files.createDirectories(dir.resolve("requests"));
    Files.writeString(dir.resolve("requests/ignored-script.txt"), "untrusted data");
    assertEquals(
      "edited snapshot",
      DirectoryReadback.preview(dir.toString()).path("workspace").path("name").asText()
    );
  }

  @Test
  void invalidFilesLinksAndBoundsRefuse() throws Exception {
    Path dir = temp.resolve("snapshot");
    Files.createDirectories(dir);
    assertThrows(Exception.class, () -> DirectoryReadback.preview(dir.toString()));
    Files.writeString(
      dir.resolve("intend-directory.json"),
      "{\"format\":\"wrong\",\"revision\":\"" + "0".repeat(64) + "\"}"
    );
    Files.writeString(dir.resolve("workspace.json"), Json.empty().toString());
    assertThrows(Exception.class, () -> DirectoryReadback.preview(dir.toString()));
    Files.writeString(
      dir.resolve("intend-directory.json"),
      "{\"format\":\"intend-directory-v1\",\"revision\":\"" + "0".repeat(64) + "\"}"
    );
    Files.write(dir.resolve("workspace.json"), new byte[] { (byte) 0xc3, (byte) 0x28 });
    assertThrows(Exception.class, () -> DirectoryReadback.preview(dir.toString()));
    Files.writeString(dir.resolve("workspace.json"), " ".repeat(4 * 1024 * 1024 + 1));
    assertThrows(Exception.class, () -> DirectoryReadback.preview(dir.toString()));
    Files.delete(dir.resolve("workspace.json"));
    Files.createSymbolicLink(dir.resolve("workspace.json"), temp.resolve("secret"));
    assertThrows(Exception.class, () -> DirectoryReadback.preview(dir.toString()));
  }

  @Test
  void mirrorsReadEditsAddsRetainsMissingAndRefusesDuplicatesLinks() throws Exception {
    var w = Json.empty();
    var a = request("a", "A", "GET", "http://localhost/a", "http", "Folder");
    var b = request("b", "B", "GET", "http://localhost/b", "http", "Folder");
    w.set("requests", Json.arr().add(a).add(b));
    Path dir = temp.resolve("mirror");
    DirectoryMirror.export(w, dir.toString(), DirectoryMirror.revision(w));
    java.util.List<Path> paths;
    try (var stream = Files.walk(dir.resolve("requests"))) {
      paths = stream.filter(Files::isRegularFile).toList();
    }
    for (Path p : paths) {
      var r = Json.M.readTree(Files.readString(p));
      if (Json.text(r, "id").equals("a")) {
        ((com.fasterxml.jackson.databind.node.ObjectNode) r).put("url", "http://localhost/edited");
        Files.writeString(p, r.toString());
      } else Files.delete(p);
    }
    var added = request("c", "C", "GET", "http://localhost/c", "http", "Other");
    Files.writeString(dir.resolve("requests/new.json"), added.toString());
    var result = DirectoryReadback.mirrors(dir.toString());
    assertEquals(1, result.path("changed").asInt());
    assertEquals(1, result.path("added").asInt());
    assertEquals(1, result.path("retainedWithoutMirror").asInt());
    assertEquals(3, result.path("workspace").path("requests").size());
    Files.writeString(dir.resolve("requests/duplicate.json"), added.toString());
    assertThrows(Exception.class, () -> DirectoryReadback.mirrors(dir.toString()));
    Files.delete(dir.resolve("requests/duplicate.json"));
    Files.createSymbolicLink(dir.resolve("requests/link.json"), dir.resolve("workspace.json"));
    assertThrows(Exception.class, () -> DirectoryReadback.mirrors(dir.toString()));
  }

  static com.fasterxml.jackson.databind.node.ObjectNode request(
    String id,
    String name,
    String method,
    String url,
    String protocol,
    String collection
  ) {
    var r = Json.obj()
      .put("id", id)
      .put("name", name)
      .put("method", method)
      .put("url", url)
      .put("protocol", protocol)
      .put("collection", collection)
      .put("body", "")
      .put("variables", "{}")
      .put("notes", "");
    for (String key : new String[] { "headers", "params", "assertions", "captures" })
      r.set(key, Json.arr());
    r.set("auth", Json.obj().put("kind", "none").put("username", "").put("secret", ""));
    return r;
  }
}
