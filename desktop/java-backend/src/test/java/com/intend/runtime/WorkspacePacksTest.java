package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class WorkspacePacksTest {

  @TempDir
  Path root;

  @Test
  void saveReloadPortableRejectsExecutableDuplicateAndMalformed() throws Exception {
    var pack = Json.obj().put("version", 1).put("name", "checks");
    pack.set(
      "assertions",
      Json.arr().add(
        Json.obj().put("target", "status").put("operator", "equals").put("expected", "200")
      )
    );
    var w = Json.empty();
    w.set("extensionPacks", Json.arr().add(pack));
    var store = new Store(root);
    store.save(w);
    assertEquals(w.path("extensionPacks"), store.load().path("extensionPacks"));
    assertEquals(w.path("extensionPacks"), DirectoryMirror.portable(w).path("extensionPacks"));
    var bad = pack.deepCopy().put("script", "bad");
    assertThrows(Exception.class, () -> WorkspacePacks.validate(Json.arr().add(bad)));
    assertThrows(Exception.class, () -> WorkspacePacks.validate(Json.arr().add(pack).add(pack)));
    var malformed = pack.deepCopy();
    ((com.fasterxml.jackson.databind.node.ObjectNode) malformed.path("assertions").get(0))
      .put("operator", "schema")
      .put("expected", "null");
    assertThrows(Exception.class, () -> WorkspacePacks.validate(Json.arr().add(malformed)));
    assertEquals(w.path("extensionPacks"), store.load().path("extensionPacks"));
  }
}
