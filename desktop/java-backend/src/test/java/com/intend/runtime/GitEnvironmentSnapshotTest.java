package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class GitEnvironmentSnapshotTest {

  @TempDir
  Path temp;

  @Test
  void explicitSnapshotPreservesSecretsAndRefusesStaleReplay() throws Exception {
    var gw = new GitWorkspace();
    Path repo = temp.resolve("repo");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    var committed = GitWorkspaceTest.workspace();
    var env = (ObjectNode) committed.path("environments").get(0);
    ((ArrayNode) env.path("values"))
      .add(Json.pair("HOST", "https://snapshot.invalid"))
      .add(Json.pair("API_TOKEN", "COMMITTED_SECRET").put("secret", true));
    GitWorkspaceTest.commit(
      gw,
      id,
      committed,
      "Baseline",
      "Fixture",
      "f@example.com",
      DirectoryMirror.revision(committed)
    );
    var active = committed.deepCopy();
    var values = (ArrayNode) active.path("environments").get(0).path("values");
    ((ObjectNode) values.get(0)).put("value", "https://current.invalid");
    ((ObjectNode) values.get(1)).put("value", "ACTIVE_SECRET");
    values
      .add(Json.pair("EXTRA_SECRET", "RETAIN_ME").put("secret", true))
      .add(Json.pair("old", "remove"));
    String before = active.toString();
    var review = gw.environmentSnapshotReview(id, active, "local");
    assertFalse(review.toString().contains("ACTIVE_SECRET"));
    assertFalse(review.toString().contains("COMMITTED_SECRET"));
    assertFalse(review.toString().contains("RETAIN_ME"));
    assertEquals(before, active.toString());
    var result = gw.environmentSnapshotApply(id, active, Json.text(review, "ticket"));
    assertEquals("https://snapshot.invalid", result.at("/environment/values/0/value").asText());
    assertEquals("ACTIVE_SECRET", result.at("/environment/values/1/value").asText());
    assertTrue(result.toString().contains("RETAIN_ME"));
    assertFalse(result.toString().contains("remove"));
    assertThrows(Exception.class, () ->
      gw.environmentSnapshotApply(id, active, Json.text(review, "ticket"))
    );
    var next = gw.environmentSnapshotReview(id, active, "local");
    active.put("name", "changed");
    assertThrows(Exception.class, () ->
      gw.environmentSnapshotApply(id, active, Json.text(next, "ticket"))
    );
    assertEquals(1, gw.history(id).path("commits").size());
  }

  @Test
  void branchChangesSecretClassificationAndDuplicateKeysRefuse() throws Exception {
    var gw = new GitWorkspace();
    Path repo = temp.resolve("repo");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    var w = GitWorkspaceTest.workspace();
    ((ArrayNode) w.path("environments").get(0).path("values")).add(
      Json.pair("ordinary", "version")
    );
    GitWorkspaceTest.commit(
      gw,
      id,
      w,
      "Baseline",
      "Fixture",
      "f@example.com",
      DirectoryMirror.revision(w)
    );
    var review = gw.environmentSnapshotReview(id, w, "local");
    var created = gw.branchReview(id, "create", "other");
    gw.branchApply(id, "create", "other", Json.text(created, "ticket"));
    var sw = gw.branchReview(id, "switch", "other");
    gw.branchApply(id, "switch", "other", Json.text(sw, "ticket"));
    assertThrows(Exception.class, () ->
      gw.environmentSnapshotApply(id, w, Json.text(review, "ticket"))
    );
    var changed = w.deepCopy();
    ((ObjectNode) changed.at("/environments/0/values/0"))
      .put("secret", true)
      .put("value", "SECRET");
    assertThrows(Exception.class, () -> gw.environmentSnapshotReview(id, changed, "local"));
    ((ArrayNode) w.at("/environments/0/values")).add(Json.pair("ordinary", "duplicate"));
    assertThrows(Exception.class, () -> gw.environmentSnapshotReview(id, w, "local"));
    assertThrows(Exception.class, () -> gw.environmentSnapshotReview(id, w, "missing"));
  }
}
