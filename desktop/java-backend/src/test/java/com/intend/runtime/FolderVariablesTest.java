package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class FolderVariablesTest {

  @TempDir
  Path root;

  @Test
  void ancestorChildEnvironmentOverrideAndIsolation() throws Exception {
    Store s = new Store(root.resolve("a"));
    FolderVariables.save(
      s,
      "A",
      Json.arr()
        .add(Json.obj().put("key", "n").put("value", "parent"))
        .add(Json.obj().put("key", "other").put("value", "inherited")),
      false
    );
    FolderVariables.save(
      s,
      "A/B",
      Json.arr().add(Json.obj().put("key", "n").put("value", "child")),
      false
    );
    assertEquals("child", Json.text(FolderVariables.effective(s, "A/B/C"), "n"));
    assertEquals("inherited", Json.text(FolderVariables.effective(s, "A/B/C"), "other"));
    assertTrue(FolderVariables.effective(s, "AB").isEmpty());
    assertTrue(FolderVariables.effective(new Store(root.resolve("b")), "A").isEmpty());
    var env = Json.empty().path("environments").get(0).deepCopy();
    ((com.fasterxml.jackson.databind.node.ArrayNode) env.path("values")).add(
      Json.pair("n", "environment")
    );
    var resolved = FolderVariables.environment(s, Json.obj().put("collection", "A/B"), env);
    assertEquals("environment", resolved.path("values").get(2).path("value").asText());
    FolderVariables.save(s, "A/B", Json.arr(), true);
    assertEquals("parent", Json.text(FolderVariables.effective(s, "A/B"), "n"));
  }

  @Test
  void strictRecordsNoPartialOverwrite() throws Exception {
    Store s = new Store(root);
    var good = Json.arr().add(Json.obj().put("key", "base").put("value", "ordinary"));
    FolderVariables.save(s, "A", good, false);
    for (String key : new String[] { "api_token", "password", "bad key" })
      assertThrows(Exception.class, () ->
        FolderVariables.save(
          s,
          "A",
          Json.arr().add(Json.obj().put("key", key).put("value", "x")),
          false
        )
      );
    assertThrows(Exception.class, () ->
      FolderVariables.save(
        s,
        "A",
        Json.arr().add(Json.obj().put("key", "x").put("value", "{{template}}")),
        false
      )
    );
    assertThrows(Exception.class, () -> FolderVariables.save(s, "A//B", good, false));
    assertEquals(good.toString(), FolderVariables.load(s, "A").path("values").toString());
  }

  @Test
  void snapshotRoundTripValidationStaleAndProjectIsolation() throws Exception {
    Store s = new Store(root.resolve("a")),
      other = new Store(root.resolve("b"));
    FolderVariables.save(
      s,
      "A",
      Json.arr().add(Json.obj().put("key", "n").put("value", "parent")),
      false
    );
    FolderVariables.save(
      s,
      "A/B",
      Json.arr().add(Json.obj().put("key", "n").put("value", "child")),
      false
    );
    var snapshot = FolderVariables.snapshot(s);
    var review = FolderVariables.previewSnapshot(other, snapshot);
    FolderVariables.importSnapshot(other, review.path("snapshot"), Json.text(review, "revision"));
    assertEquals("child", Json.text(FolderVariables.effective(other, "A/B"), "n"));
    FolderVariables.save(other, "C", Json.arr(), false);
    assertThrows(Exception.class, () ->
      FolderVariables.importSnapshot(other, snapshot, Json.text(review, "revision"))
    );
    var bad = snapshot.deepCopy();
    ((com.fasterxml.jackson.databind.node.ObjectNode) bad.path("records")).set(
      "D",
      Json.arr().add(Json.obj().put("key", "password").put("value", "no"))
    );
    assertThrows(Exception.class, () -> FolderVariables.previewSnapshot(other, bad));
    assertTrue(FolderVariables.load(other, "C").path("found").asBoolean());
    var empty = Json.obj().put("format", "intend-folder-values-v1").set("records", Json.obj());
    FolderVariables.importSnapshot(other, empty, FolderVariables.revision(other));
    assertTrue(FolderVariables.read(other).isEmpty());
    assertEquals(2, FolderVariables.read(s).size());
  }

  @Test
  void mergePreviewApplyStaleBoundsAndUnrelatedRetained() throws Exception {
    Store s = new Store(root);
    var parent = Json.arr().add(Json.obj().put("key", "n").put("value", "parent"));
    FolderVariables.save(s, "A", parent, false);
    FolderVariables.save(s, "A/B", parent, false);
    FolderVariables.save(s, "Standalone", parent, false);
    var incoming = Json.obj();
    incoming.set("A/B", Json.arr().add(Json.obj().put("key", "n").put("value", "imported")));
    incoming.set("New Folder", parent);
    incoming.set("A", parent);
    var preview = FolderVariables.previewMerge(s, incoming);
    assertEquals(1, preview.path("added").asInt());
    assertEquals(1, preview.path("replaced").asInt());
    assertEquals(1, preview.path("unchanged").asInt());
    assertEquals("New Folder", preview.path("addedPaths").get(0).asText());
    assertEquals("A/B", preview.path("replacedPaths").get(0).asText());
    FolderVariables.save(s, "Other", parent, false);
    assertThrows(Exception.class, () ->
      FolderVariables.importMerge(s, incoming, Json.text(preview, "revision"))
    );
    var fresh = FolderVariables.previewMerge(s, incoming);
    assertEquals(1, fresh.path("added").asInt());
    var applied = FolderVariables.importMerge(s, incoming, Json.text(fresh, "revision"));
    assertEquals(1, applied.path("added").asInt());
    assertEquals(1, applied.path("replaced").asInt());
    assertEquals(1, applied.path("unchanged").asInt());
    assertEquals("imported", Json.text(FolderVariables.effective(s, "A/B"), "n"));
    assertTrue(FolderVariables.load(s, "Standalone").path("found").asBoolean());
    assertTrue(FolderVariables.load(s, "Other").path("found").asBoolean());
    assertEquals(5, FolderVariables.read(s).size());
    var empty = FolderVariables.importMerge(s, Json.obj(), FolderVariables.revision(s));
    assertEquals(0, empty.path("added").asInt());
    assertEquals(5, FolderVariables.read(s).size());
    var bad = Json.obj();
    bad.set("D", Json.arr().add(Json.obj().put("key", "api_token").put("value", "no")));
    assertThrows(Exception.class, () -> FolderVariables.previewMerge(s, bad));
    assertThrows(Exception.class, () ->
      FolderVariables.importMerge(s, bad, FolderVariables.revision(s))
    );
    assertFalse(FolderVariables.load(s, "D").path("found").asBoolean());
    var templated = Json.obj();
    templated.set("D", Json.arr().add(Json.obj().put("key", "x").put("value", "{{y}}")));
    assertThrows(Exception.class, () -> FolderVariables.previewMerge(s, templated));
  }

  @Test
  void subtreeMoveDeleteCollisionAndStale() throws Exception {
    Store s = new Store(root);
    var values = Json.arr().add(Json.obj().put("key", "n").put("value", "parent"));
    for (String path : new String[] { "A", "A/B", "AB", "C" })
      FolderVariables.save(s, path, values, false);
    assertThrows(Exception.class, () -> FolderVariables.subtree(s, "A", "C", "rename"));
    assertThrows(Exception.class, () -> FolderVariables.subtree(s, "A", "A/B", "rename"));
    var move = FolderVariables.subtree(s, "A", "D", "rename");
    assertEquals(2, move.path("affectedFolders").asInt());
    FolderVariables.importSnapshot(s, move.path("snapshot"), Json.text(move, "revision"));
    assertFalse(FolderVariables.load(s, "A").path("found").asBoolean());
    assertEquals("parent", Json.text(FolderVariables.effective(s, "D/B"), "n"));
    assertTrue(FolderVariables.load(s, "AB").path("found").asBoolean());
    var staleDeletion = FolderVariables.subtree(s, "D", "", "delete");
    FolderVariables.save(s, "E", values, false);
    assertThrows(Exception.class, () ->
      FolderVariables.importSnapshot(
        s,
        staleDeletion.path("snapshot"),
        Json.text(staleDeletion, "revision")
      )
    );
    var deletion = FolderVariables.subtree(s, "D", "", "delete");
    FolderVariables.importSnapshot(s, deletion.path("snapshot"), Json.text(deletion, "revision"));
    assertFalse(FolderVariables.load(s, "D/B").path("found").asBoolean());
    assertTrue(FolderVariables.load(s, "AB").path("found").asBoolean());
  }
}
