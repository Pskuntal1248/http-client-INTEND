package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.List;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class GitWorkspaceTest {

  @TempDir
  Path temp;

  static ObjectNode workspace() {
    ObjectNode w = Json.empty();
    ObjectNode r = Json.obj()
      .put("id", "r1")
      .put("name", "List projects")
      .put("collection", "Project API")
      .put("protocol", "http")
      .put("method", "GET")
      .put("url", "https://example.com/projects?token=PRIVATE")
      .put("body", "PRIVATE")
      .put("variables", "{}")
      .put("notes", "PRIVATE");
    for (String k : new String[] { "headers", "params", "captures", "assertions" })
      r.set(k, Json.arr());
    r.set("auth", Json.obj().put("kind", "bearer").put("secret", "PRIVATE"));
    ((ArrayNode) w.path("requests")).add(r);
    return w;
  }

  static ObjectNode commit(
    GitWorkspace gw,
    String id,
    com.fasterxml.jackson.databind.JsonNode w,
    String msg,
    String name,
    String email,
    String rev
  ) throws Exception {
    gw.preview(id, w);
    return gw.commit(id, w, msg, name, email, rev);
  }

  @Test
  void linkInitCommitHistory() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("repo");
    Files.createDirectory(repo);
    ObjectNode linked = gw.link(repo.toString());
    assertFalse(linked.path("repository").asBoolean());
    ObjectNode init = gw.init(Json.text(linked, "rootId"));
    assertEquals("main", Json.text(init, "branch"));
    ObjectNode w = workspace();
    String revision = DirectoryMirror.revision(w);
    Files.writeString(repo.resolve("unrelated.txt"), "keep me");
    ObjectNode done = commit(
      gw,
      Json.text(linked, "rootId"),
      w,
      "Add collection",
      "Parth",
      "parth@example.com",
      revision
    );
    assertTrue(Json.text(done, "commit").matches("[0-9a-f]{40}"));
    assertEquals("main", Json.text(done, "branch"));
    try (var paths = Files.walk(repo.resolve("requests"))) {
      for (Path p : paths.filter(Files::isRegularFile).toList())
        assertFalse(Files.readString(p).contains("PRIVATE"));
    }
    assertFalse(Files.readString(repo.resolve("workspace.json")).contains("PRIVATE"));
    assertEquals("keep me", Files.readString(repo.resolve("unrelated.txt")));
    String tracked = GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "ls-tree", "-r", "--name-only", "HEAD"),
      repo,
      15
    );
    assertFalse(tracked.contains("unrelated.txt"));
    assertTrue(tracked.contains("requests/"));
    ObjectNode history = gw.history(Json.text(linked, "rootId"));
    assertEquals(1, history.path("commits").size());
    assertEquals("Add collection", history.path("commits").get(0).path("subject").asText());
    assertThrows(Exception.class, () ->
      commit(gw, Json.text(linked, "rootId"), w, "Again", "Parth", "parth@example.com", revision)
    );
    w.put("name", "Changed workspace");
    assertThrows(Exception.class, () ->
      commit(gw, Json.text(linked, "rootId"), w, "Change", "Parth", "parth@example.com", revision)
    );
    commit(
      gw,
      Json.text(linked, "rootId"),
      w,
      "Rename workspace",
      "Parth",
      "parth@example.com",
      DirectoryMirror.revision(w)
    );
    assertEquals(2, gw.history(Json.text(linked, "rootId")).path("commits").size());
    gw.close();
  }

  @Test
  void hooksNeverRunAndDeletionTracked() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("repo2");
    Files.createDirectory(repo);
    ObjectNode linked = gw.link(repo.toString());
    gw.init(Json.text(linked, "rootId"));
    ObjectNode w = workspace();
    commit(gw, Json.text(linked, "rootId"), w, "One", "A U", "a@b.co", DirectoryMirror.revision(w));
    Path hook = repo.resolve(".git/hooks/pre-commit");
    Files.writeString(hook, "#!/bin/sh\ntouch \"" + repo.resolve("hook-ran") + "\"\n");
    hook.toFile().setExecutable(true);
    ((ObjectNode) ((ArrayNode) w.path("requests")).get(0)).put("name", "Renamed");
    commit(gw, Json.text(linked, "rootId"), w, "Two", "A U", "a@b.co", DirectoryMirror.revision(w));
    assertFalse(Files.exists(repo.resolve("hook-ran")));
    try (var s = Files.list(repo.resolve("requests/Project-API"))) {
      assertEquals(1, s.count());
    }
    gw.close();
  }

  @Test
  void preStagedUnrelatedWorkIsNotCommitted() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("repo3");
    Files.createDirectory(repo);
    ObjectNode linked = gw.link(repo.toString());
    gw.init(Json.text(linked, "rootId"));
    Files.writeString(repo.resolve("notes.txt"), "user staged work");
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "--", "notes.txt"), repo, 15);
    ObjectNode w = workspace();
    commit(
      gw,
      Json.text(linked, "rootId"),
      w,
      "Add collection",
      "A U",
      "a@b.co",
      DirectoryMirror.revision(w)
    );
    String tracked = GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "ls-tree", "-r", "--name-only", "HEAD"),
      repo,
      15
    );
    assertFalse(
      tracked.contains("notes.txt"),
      "pre-staged user file must not enter the collection commit"
    );
    String stillStaged = GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "diff", "--cached", "--name-only"),
      repo,
      15
    );
    assertTrue(stillStaged.contains("notes.txt"), "user staged work must remain staged afterwards");
    gw.close();
  }

  @Test
  void preExistingMirrorPathsBlockCommit() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("repo4");
    Files.createDirectory(repo);
    Files.writeString(repo.resolve("workspace.json"), "{\"user\":\"content\"}");
    Files.createDirectories(repo.resolve("requests"));
    Files.writeString(repo.resolve("requests/keep.json"), "{\"mine\":true}");
    ObjectNode linked = gw.link(repo.toString());
    gw.init(Json.text(linked, "rootId"));
    ObjectNode w = workspace();
    ObjectNode preview = gw.preview(Json.text(linked, "rootId"), w);
    assertTrue(preview.path("collisionsTotal").asInt() >= 1, "preview must surface the collision");
    Exception error = assertThrows(Exception.class, () ->
      commit(
        gw,
        Json.text(linked, "rootId"),
        w,
        "Add",
        "A U",
        "a@b.co",
        DirectoryMirror.revision(w)
      )
    );
    assertTrue(
      String.valueOf(error.getMessage()).contains("not part of a previous collection commit"),
      String.valueOf(error.getMessage())
    );
    assertEquals(
      "{\"user\":\"content\"}",
      Files.readString(repo.resolve("workspace.json")),
      "pre-existing file must be intact"
    );
    Files.delete(repo.resolve("workspace.json"));
    commit(gw, Json.text(linked, "rootId"), w, "Add", "A U", "a@b.co", DirectoryMirror.revision(w));
    assertTrue(
      Files.readString(repo.resolve("requests/keep.json")).contains("mine"),
      "user file under requests/ survives"
    );
    String tracked = GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "ls-tree", "-r", "--name-only", "HEAD"),
      repo,
      15
    );
    assertFalse(tracked.contains("keep.json"), "user file under requests/ is never committed");
    ObjectNode w2 = workspace();
    ((ObjectNode) ((ArrayNode) w2.path("requests")).get(0)).put("name", "Renamed");
    commit(
      gw,
      Json.text(linked, "rootId"),
      w2,
      "Rename",
      "A U",
      "a@b.co",
      DirectoryMirror.revision(w2)
    );
    assertTrue(
      Files.exists(repo.resolve("requests/keep.json")),
      "deletion sweep must not remove user files"
    );
    gw.close();
  }

  @Test
  void externallyChangedMirrorBlocksCommit() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("repo5");
    Files.createDirectory(repo);
    ObjectNode linked = gw.link(repo.toString());
    gw.init(Json.text(linked, "rootId"));
    ObjectNode w = workspace();
    commit(gw, Json.text(linked, "rootId"), w, "One", "A U", "a@b.co", DirectoryMirror.revision(w));
    Path mirror;
    try (var s = Files.list(repo.resolve("requests/Project-API"))) {
      mirror = s
        .filter(p -> p.toString().endsWith(".json"))
        .findFirst()
        .orElseThrow();
    }
    Files.writeString(mirror, "{\"hand\":\"edited\"}");
    ObjectNode w2 = workspace();
    w2.put("name", "Changed workspace");
    Exception error = assertThrows(Exception.class, () ->
      commit(
        gw,
        Json.text(linked, "rootId"),
        w2,
        "Two",
        "A U",
        "a@b.co",
        DirectoryMirror.revision(w2)
      )
    );
    assertTrue(
      String.valueOf(error.getMessage()).contains("changed outside INTEND"),
      String.valueOf(error.getMessage())
    );
    assertEquals(
      "{\"hand\":\"edited\"}",
      Files.readString(mirror),
      "external edit must be preserved"
    );
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "checkout", "--", "."), repo, 15);
    commit(
      gw,
      Json.text(linked, "rootId"),
      w2,
      "Two",
      "A U",
      "a@b.co",
      DirectoryMirror.revision(w2)
    );
    assertEquals(2, gw.history(Json.text(linked, "rootId")).path("commits").size());
    gw.close();
  }

  @Test
  void preExistingReadmeIsNeverTouched() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("repo6");
    Files.createDirectory(repo);
    Files.writeString(repo.resolve("README.md"), "user readme");
    ObjectNode linked = gw.link(repo.toString());
    gw.init(Json.text(linked, "rootId"));
    ObjectNode w = workspace();
    commit(gw, Json.text(linked, "rootId"), w, "One", "A U", "a@b.co", DirectoryMirror.revision(w));
    assertEquals(
      "user readme",
      Files.readString(repo.resolve("README.md")),
      "pre-existing README is never overwritten"
    );
    String tracked = GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "ls-tree", "-r", "--name-only", "HEAD"),
      repo,
      15
    );
    assertFalse(tracked.contains("README.md"), "pre-existing README is never committed by INTEND");
    gw.close();
  }

  @Test
  void previewListsFileLevelChanges() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("repo7");
    Files.createDirectory(repo);
    ObjectNode linked = gw.link(repo.toString());
    gw.init(Json.text(linked, "rootId"));
    ObjectNode w = workspace();
    ObjectNode preview = gw.preview(Json.text(linked, "rootId"), w);
    assertEquals(0, preview.path("collisionsTotal").asInt());
    assertTrue(preview.path("changesTotal").asInt() >= 3, "first review lists new mirror files");
    boolean sawWorkspace = false,
      sawRequest = false;
    for (var c : preview.path("changes")) {
      if (
        Json.text(c, "path").equals("workspace.json") && Json.text(c, "kind").equals("new")
      ) sawWorkspace = true;
      if (
        Json.text(c, "path").startsWith("requests/") && Json.text(c, "kind").equals("new")
      ) sawRequest = true;
    }
    assertTrue(sawWorkspace && sawWorkspace && sawRequest, "workspace and request entries visible");
    commit(gw, Json.text(linked, "rootId"), w, "One", "A U", "a@b.co", DirectoryMirror.revision(w));
    assertEquals(
      0,
      gw.preview(Json.text(linked, "rootId"), w).path("changesTotal").asInt(),
      "clean re-review shows no changes"
    );
    ObjectNode w3 = workspace();
    ((ObjectNode) ((ArrayNode) w3.path("requests")).get(0)).put("url", "https://example.com/v2");
    ObjectNode second = gw.preview(Json.text(linked, "rootId"), w3);
    boolean sawChanged = false;
    for (var c : second.path("changes"))
      if (
        Json.text(c, "kind").equals("changed") && Json.text(c, "path").startsWith("requests/")
      ) sawChanged = true;
    assertTrue(sawChanged, "edit shows as changed request file");
    gw.close();
  }

  @Test
  void rejectsSymlinkMirrorAndStagedMirrorWork() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("guard");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    ObjectNode w = workspace();
    Path outside = temp.resolve("outside");
    Files.createDirectory(outside);
    Files.createSymbolicLink(repo.resolve("requests"), outside);
    assertTrue(gw.preview(id, w).path("collisionsTotal").asInt() > 0);
    assertThrows(Exception.class, () ->
      commit(gw, id, w, "One", "A U", "a@b.co", DirectoryMirror.revision(w))
    );
    assertEquals(0, Files.list(outside).count());
    Files.delete(repo.resolve("requests"));
    commit(gw, id, w, "One", "A U", "a@b.co", DirectoryMirror.revision(w));
    Files.writeString(repo.resolve("workspace.json"), "staged user edit");
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "workspace.json"), repo, 15);
    GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "checkout", "HEAD", "--", "workspace.json"),
      repo,
      15
    );
    // A staged-only edit with the disk restored separately must still block.
    Files.writeString(repo.resolve("workspace.json"), "staged user edit");
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "workspace.json"), repo, 15);
    Files.writeString(
      repo.resolve("workspace.json"),
      GitWorkspace.run(
        List.of("git", "-C", repo.toString(), "show", "HEAD:workspace.json"),
        repo,
        15
      )
    );
    assertTrue(gw.preview(id, w).path("collisions").toString().contains("pre-staged work"));
  }

  @Test
  void repoChangeAfterReviewRequiresFreshReview() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("race");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    ObjectNode w = workspace();
    gw.preview(id, w);
    Files.writeString(repo.resolve("README.md"), "created after review");
    assertThrows(Exception.class, () ->
      gw.commit(id, w, "One", "A U", "a@b.co", DirectoryMirror.revision(w))
    );
    assertEquals("created after review", Files.readString(repo.resolve("README.md")));
  }

  @Test
  void existingStagedModificationDeletionAndRequestFileStayStaged() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("existing-index");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    Files.writeString(repo.resolve("notes.txt"), "original");
    Files.writeString(repo.resolve("remove.txt"), "original");
    Files.createDirectory(repo.resolve("requests"));
    Files.writeString(repo.resolve("requests/custom.json"), "original");
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "."), repo, 15);
    GitWorkspace.run(
      List.of(
        "git",
        "-C",
        repo.toString(),
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=f@b.co",
        "commit",
        "-m",
        "User baseline"
      ),
      repo,
      15
    );
    Files.writeString(repo.resolve("notes.txt"), "staged modification");
    Files.writeString(repo.resolve("requests/custom.json"), "staged custom request");
    Files.delete(repo.resolve("remove.txt"));
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "-A"), repo, 15);
    String before = GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "diff", "--cached", "--raw"),
      repo,
      15
    );
    ObjectNode w = workspace();
    commit(gw, id, w, "Collection", "A U", "a@b.co", DirectoryMirror.revision(w));
    assertEquals(
      before,
      GitWorkspace.run(List.of("git", "-C", repo.toString(), "diff", "--cached", "--raw"), repo, 15)
    );
    assertEquals(
      "original",
      GitWorkspace.run(List.of("git", "-C", repo.toString(), "show", "HEAD:notes.txt"), repo, 15)
    );
    assertEquals(
      "original",
      GitWorkspace.run(List.of("git", "-C", repo.toString(), "show", "HEAD:remove.txt"), repo, 15)
    );
    assertEquals(
      "original",
      GitWorkspace.run(
        List.of("git", "-C", repo.toString(), "show", "HEAD:requests/custom.json"),
        repo,
        15
      )
    );
  }

  @Test
  void comparesOnlyCommittedOwnedMirrorPaths() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("compare");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    ObjectNode w = workspace();
    String first = Json.text(
      commit(gw, id, w, "One", "A U", "a@b.co", DirectoryMirror.revision(w)),
      "commit"
    );
    ((ObjectNode) w.path("requests").get(0)).put("url", "https://example.com/changed");
    String second = Json.text(
      commit(gw, id, w, "Two", "A U", "a@b.co", DirectoryMirror.revision(w)),
      "commit"
    );
    Files.writeString(repo.resolve("notes.txt"), "PRIVATE UNRELATED");
    Files.writeString(repo.resolve("workspace.json"), "PRIVATE WORKING EDIT");
    Path marker = repo.resolve("diff-ran");
    Path driver = repo.resolve("driver.sh");
    Files.writeString(driver, "#!/bin/sh\ntouch " + marker + "\n");
    driver.toFile().setExecutable(true);
    GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "config", "diff.hostile.command", driver.toString()),
      repo,
      15
    );
    Files.writeString(repo.resolve(".gitattributes"), "*.json diff=hostile\n");
    String diff = Json.text(gw.compare(id, first, second), "diff");
    assertFalse(Files.exists(marker), "external diff driver must never run");
    assertTrue(diff.contains("https://example.com/changed"));
    assertTrue(diff.contains("requests/"));
    assertFalse(diff.contains("PRIVATE"));
    assertFalse(diff.contains("notes.txt"));
    assertThrows(Exception.class, () -> gw.compare(id, "HEAD", second));
    assertThrows(Exception.class, () -> gw.compare(id, "0".repeat(40), second));
    assertEquals("PRIVATE WORKING EDIT", Files.readString(repo.resolve("workspace.json")));
    assertEquals(
      second,
      GitWorkspace.run(List.of("git", "-C", repo.toString(), "rev-parse", "HEAD"), repo, 15).trim()
    );
  }

  @Test
  void reviewedLocalBranchesPreserveDataAndGuardDirtyState() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("branches");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    ObjectNode w = workspace();
    commit(gw, id, w, "Base", "A U", "a@b.co", DirectoryMirror.revision(w));
    String head = GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "rev-parse", "HEAD"),
      repo,
      15
    ).trim();
    ObjectNode review = gw.branchReview(id, "create", "feature/test");
    gw.branchApply(id, "create", "feature/test", Json.text(review, "ticket"));
    assertEquals("main", GitWorkspace.branch(repo));
    String usedTicket = Json.text(review, "ticket");
    assertThrows(Exception.class, () -> gw.branchApply(id, "create", "feature/again", usedTicket));
    review = gw.branchReview(id, "switch", "feature/test");
    gw.branchApply(id, "switch", "feature/test", Json.text(review, "ticket"));
    assertEquals("feature/test", GitWorkspace.branch(repo));
    assertEquals(
      head,
      GitWorkspace.run(List.of("git", "-C", repo.toString(), "rev-parse", "HEAD"), repo, 15).trim()
    );
    Files.writeString(repo.resolve("user.txt"), "untracked");
    assertThrows(Exception.class, () -> gw.branchReview(id, "switch", "main"));
    Files.delete(repo.resolve("user.txt"));
    review = gw.branchReview(id, "switch", "main");
    Files.writeString(repo.resolve("user.txt"), "new since review");
    String ticket = Json.text(review, "ticket");
    assertThrows(Exception.class, () -> gw.branchApply(id, "switch", "main", ticket));
    assertEquals("feature/test", GitWorkspace.branch(repo));
    Files.delete(repo.resolve("user.txt"));
    Files.writeString(repo.resolve("workspace.json"), "staged user edit");
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "workspace.json"), repo, 15);
    assertThrows(Exception.class, () -> gw.branchReview(id, "switch", "main"));
    assertEquals("staged user edit", Files.readString(repo.resolve("workspace.json")));
    assertThrows(Exception.class, () -> gw.branchReview(id, "create", "../bad"));
  }

  @Test
  void branchSwitchNeverOverwritesIgnoredFile() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("ignored-branch");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    ObjectNode w = workspace();
    commit(gw, id, w, "Base", "A U", "a@b.co", DirectoryMirror.revision(w));
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "switch", "-c", "other"), repo, 15);
    Files.writeString(repo.resolve("secret.txt"), "target tracked");
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "secret.txt"), repo, 15);
    GitWorkspace.run(
      List.of(
        "git",
        "-C",
        repo.toString(),
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=f@b.co",
        "commit",
        "-m",
        "target"
      ),
      repo,
      15
    );
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "switch", "main"), repo, 15);
    Files.writeString(repo.resolve(".git/info/exclude"), "secret.txt\n");
    Files.writeString(repo.resolve("secret.txt"), "ignored private user data");
    ObjectNode review = gw.branchReview(id, "switch", "other");
    assertThrows(Exception.class, () ->
      gw.branchApply(id, "switch", "other", Json.text(review, "ticket"))
    );
    assertEquals("ignored private user data", Files.readString(repo.resolve("secret.txt")));
    assertEquals("main", GitWorkspace.branch(repo));
  }

  @Test
  void branchReviewRefusesInProgressMergeAndTargetMovedAfterReview() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("branch-race");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    ObjectNode w = workspace();
    commit(gw, id, w, "Base", "A U", "a@b.co", DirectoryMirror.revision(w));
    String head = GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "rev-parse", "HEAD"),
      repo,
      15
    ).trim();
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "branch", "other"), repo, 15);
    Files.writeString(repo.resolve(".git/MERGE_HEAD"), head);
    assertThrows(Exception.class, () -> gw.branchReview(id, "switch", "other"));
    Files.delete(repo.resolve(".git/MERGE_HEAD"));
    ObjectNode review = gw.branchReview(id, "switch", "other");
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "branch", "-D", "other"), repo, 15);
    assertThrows(Exception.class, () ->
      gw.branchApply(id, "switch", "other", Json.text(review, "ticket"))
    );
    assertEquals("main", GitWorkspace.branch(repo));
  }

  @Test
  void branchEnvironmentsProjectScopedIdOnlyAndReviewedBranch() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("env-branches");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    ObjectNode w = workspace();
    commit(gw, id, w, "Base", "A U", "a@b.co", DirectoryMirror.revision(w));
    Store a = new Store(temp.resolve("project-a")),
      b = new Store(temp.resolve("project-b"));
    String env = Json.text(w.path("environments").get(0), "id");
    ObjectNode current = gw.environmentBinding(id, a, w, "read", "", "", "");
    String head = Json.text(current, "head");
    gw.environmentBinding(id, a, w, "bind", "main", head, env);
    assertFalse(gw.environmentBinding(id, b, w, "read", "", "", "").path("available").asBoolean());
    assertEquals(
      env,
      Json.text(gw.environmentBinding(id, a, w, "resolve", "main", head, ""), "environmentId")
    );
    ObjectNode missing = w.deepCopy();
    ((ObjectNode) missing.path("environments").get(0)).put("id", "replacement");
    missing.put("selectedEnvironment", "replacement");
    assertThrows(Exception.class, () ->
      gw.environmentBinding(id, a, missing, "resolve", "main", head, "")
    );
    String disk = Files.readString(a.root.resolve("git-branch-environments.json"));
    assertTrue(disk.contains(env));
    assertFalse(disk.contains("values"));
    assertFalse(disk.contains("url"));
    assertFalse(Files.exists(repo.resolve("git-branch-environments.json")));
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "switch", "-c", "other"), repo, 15);
    assertThrows(Exception.class, () ->
      gw.environmentBinding(id, a, w, "resolve", "main", head, "")
    );
    assertEquals(
      "",
      Json.text(gw.environmentBinding(id, a, w, "read", "", "", ""), "environmentId")
    );
    assertThrows(Exception.class, () ->
      gw.environmentBinding(id, a, w, "bind", "other", head, "missing")
    );
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "switch", "main"), repo, 15);
    gw.environmentBinding(id, a, w, "bind", "main", head, "");
    assertEquals(
      "",
      Json.text(gw.environmentBinding(id, a, w, "read", "", "", ""), "environmentId")
    );
  }

  void conflictingRepo(GitWorkspace gw, String id, Path repo) throws Exception {
    ObjectNode w = workspace();
    commit(gw, id, w, "Base", "A U", "a@b.co", DirectoryMirror.revision(w));
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "switch", "-c", "other"), repo, 15);
    ObjectNode theirs = w.deepCopy();
    theirs.put("name", "Theirs");
    Files.writeString(repo.resolve("workspace.json"), theirs.toString());
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "workspace.json"), repo, 15);
    GitWorkspace.run(
      List.of(
        "git",
        "-C",
        repo.toString(),
        "-c",
        "user.name=F",
        "-c",
        "user.email=f@b.co",
        "commit",
        "-m",
        "theirs"
      ),
      repo,
      15
    );
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "switch", "main"), repo, 15);
    ObjectNode ours = w.deepCopy();
    ours.put("name", "Ours");
    Files.writeString(repo.resolve("workspace.json"), ours.toString());
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "workspace.json"), repo, 15);
    GitWorkspace.run(
      List.of(
        "git",
        "-C",
        repo.toString(),
        "-c",
        "user.name=F",
        "-c",
        "user.email=f@b.co",
        "commit",
        "-m",
        "ours"
      ),
      repo,
      15
    );
    assertThrows(Exception.class, () ->
      GitWorkspace.run(
        List.of(
          "git",
          "-C",
          repo.toString(),
          "-c",
          "user.name=F",
          "-c",
          "user.email=f@b.co",
          "merge",
          "other"
        ),
        repo,
        15
      )
    );
  }

  @Test
  void conflictResolutionReviewedExactPathPreservesOtherStaging() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("conflicts");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    conflictingRepo(gw, id, repo);
    ObjectNode read = gw.conflictRead(id, "workspace.json");
    assertEquals(3, read.path("stages").size());
    assertTrue(Json.text(read, "working").contains("<<<<<<<"));
    Files.writeString(repo.resolve("unrelated.txt"), "user staged");
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "unrelated.txt"), repo, 15);
    String head = GitWorkspace.run(
      List.of("git", "-C", repo.toString(), "rev-parse", "HEAD"),
      repo,
      15
    );
    String ours = read.path("stages").get(1).path("content").asText();
    assertThrows(Exception.class, () -> gw.conflictReview(id, "workspace.json", "not json"));
    ObjectNode review = gw.conflictReview(id, "workspace.json", ours);
    assertEquals(0, gw.conflictApply(id, Json.text(review, "ticket")).path("remaining").asInt());
    assertEquals(ours, Files.readString(repo.resolve("workspace.json")));
    assertEquals(
      head,
      GitWorkspace.run(List.of("git", "-C", repo.toString(), "rev-parse", "HEAD"), repo, 15)
    );
    assertTrue(Files.exists(repo.resolve(".git/MERGE_HEAD")));
    assertTrue(
      GitWorkspace.run(
        List.of("git", "-C", repo.toString(), "diff", "--cached", "--name-only"),
        repo,
        15
      ).contains("unrelated.txt")
    );
    assertThrows(Exception.class, () -> gw.conflictApply(id, Json.text(review, "ticket")));
  }

  @Test
  void conflictResolutionRefusesWorkingIndexRaceAndUnownedPaths() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    Path repo = temp.resolve("conflict-race");
    Files.createDirectory(repo);
    String id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    conflictingRepo(gw, id, repo);
    ObjectNode read = gw.conflictRead(id, "workspace.json");
    String ours = read.path("stages").get(1).path("content").asText();
    ObjectNode review = gw.conflictReview(id, "workspace.json", ours);
    String edited = Json.text(read, "working") + "\nuser change";
    Files.writeString(repo.resolve("workspace.json"), edited);
    assertThrows(Exception.class, () ->
      gw.conflictReview(id, "workspace.json", ours, Json.text(read, "sourceState"))
    );
    assertThrows(Exception.class, () -> gw.conflictApply(id, Json.text(review, "ticket")));
    assertEquals(edited, Files.readString(repo.resolve("workspace.json")));
    assertThrows(Exception.class, () -> gw.conflictRead(id, "../unrelated.txt"));
    Files.writeString(repo.resolve("workspace.json"), Json.text(read, "working"));
    ObjectNode second = gw.conflictReview(id, "workspace.json", ours);
    Files.writeString(repo.resolve("new.txt"), "new index entry");
    GitWorkspace.run(List.of("git", "-C", repo.toString(), "add", "new.txt"), repo, 15);
    assertThrows(Exception.class, () -> gw.conflictApply(id, Json.text(second, "ticket")));
    assertTrue(Files.readString(repo.resolve("workspace.json")).contains("<<<<<<<"));
  }

  @Test
  void refusesHomeRelativeAndStale() throws Exception {
    GitWorkspace gw = new GitWorkspace();
    assertThrows(Exception.class, () -> gw.link(System.getProperty("user.home")));
    assertThrows(Exception.class, () -> gw.link("relative/path"));
    assertThrows(Exception.class, () -> gw.status("stale"));
  }
}
