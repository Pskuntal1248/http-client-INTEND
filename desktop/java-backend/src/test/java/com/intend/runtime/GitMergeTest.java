package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class GitMergeTest {

  @TempDir
  Path temp;

  GitWorkspace gw;
  String id;
  Path repo;
  ObjectNode base;

  void setup() throws Exception {
    repo = temp.resolve("repo");
    // Match GitWorkspace.link even when the Windows temp directory has an 8.3 alias.
    repo = Files.createDirectory(repo).toRealPath();
    gw = new GitWorkspace();
    id = Json.text(gw.link(repo.toString()), "rootId");
    gw.init(id);
    base = GitWorkspaceTest.workspace();
    commit(base, "Base");
  }

  void commit(ObjectNode w, String msg) throws Exception {
    GitWorkspaceTest.commit(
      gw,
      id,
      w,
      msg,
      "Fixture",
      "f@example.com",
      DirectoryMirror.revision(w)
    );
  }

  String git(String... args) throws Exception {
    var cmd = new ArrayList<>(List.of("git", "-C", repo.toString()));
    cmd.addAll(List.of(args));
    return GitWorkspace.run(cmd, repo, 30).trim();
  }

  void branch(String action, String target) throws Exception {
    var review = gw.branchReview(id, action, target);
    gw.branchApply(id, action, target, Json.text(review, "ticket"));
  }

  String review(String action, String target) throws Exception {
    return Json.text(
      gw.mergeReview(id, action, target, "Fixture", "f@example.com", "Merge reviewed"),
      "ticket"
    );
  }

  void diverge(boolean conflict) throws Exception {
    branch("create", "other");
    branch("switch", "other");
    ObjectNode w = base.deepCopy();
    w.put("name", "Theirs");
    commit(w, "Theirs");
    branch("switch", "main");
    w = base.deepCopy();
    if (conflict) w.put("name", "Ours");
    else ((ObjectNode) w.path("environments").get(0)).put("name", "Ours environment");
    commit(w, "Ours");
  }

  @Test
  void cleanLifecycleStartReconcileFinishTwoParents() throws Exception {
    setup();
    diverge(false);
    String old = git("rev-parse", "HEAD");
    String token = review("start", "other");
    assertFalse(Files.exists(repo.resolve(".git/MERGE_HEAD")));
    gw.mergeApply(id, token);
    assertTrue(Files.exists(repo.resolve(".git/MERGE_HEAD")));
    assertEquals(old, git("rev-parse", "HEAD"));
    assertThrows(Exception.class, () -> gw.mergeApply(id, token));
    assertThrows(Exception.class, () -> review("finish", ""));
    gw.mergeApply(id, review("reconcile", ""));
    gw.mergeApply(id, review("finish", ""));
    assertFalse(gw.mergeStatus(id).path("active").asBoolean());
    assertEquals(3, git("rev-list", "--parents", "-n", "1", "HEAD").split(" ").length);
    assertTrue(git("status", "--porcelain").isBlank());
    assertEquals(
      "Theirs",
      Json.parse(Files.readString(repo.resolve("workspace.json")))
        .path("name")
        .asText()
    );
  }

  @Test
  void conflictsReviewResolutionThenAbortAndStaleRefusal() throws Exception {
    setup();
    diverge(true);
    String old = git("rev-parse", "HEAD");
    gw.mergeApply(id, review("start", "other"));
    assertTrue(git("ls-files", "--unmerged").contains("workspace.json"));
    assertThrows(Exception.class, () -> review("finish", ""));
    assertThrows(Exception.class, () -> review("reconcile", ""));
    var abortReview = gw.mergeReview(id, "abort", "", "Fixture", "f@example.com", "Discard");
    assertTrue(abortReview.path("paths").toString().contains("workspace.json"));
    assertTrue(abortReview.path("discardedFiles").toString().contains("<<<<<<<"));
    assertFalse(abortReview.path("unstagedDiff").asText().isEmpty());
    String abort = Json.text(abortReview, "ticket");
    Files.writeString(repo.resolve("workspace.json"), "edited resolution");
    assertThrows(Exception.class, () -> gw.mergeApply(id, abort));
    gw.mergeApply(id, review("abort", ""));
    assertEquals(old, git("rev-parse", "HEAD"));
    assertTrue(git("status", "--porcelain").isBlank());
  }

  @Test
  void conflictsResolveAndReconcileKeepWorkspaceAuthoritative() throws Exception {
    setup();
    diverge(true);
    gw.mergeApply(id, review("start", "other"));
    for (String path : List.of("workspace.json", "intend-directory.json")) {
      String unmerged = git("ls-files", "--unmerged", "--", path);
      if (unmerged.isBlank()) continue;
      if (path.equals("workspace.json")) {
        var read = gw.conflictRead(id, path);
        String ours = "";
        for (var stage : read.path("stages"))
          if (Json.text(stage, "stage").equals("2")) ours = Json.text(stage, "content");
        var r = gw.conflictReview(id, path, ours);
        gw.conflictApply(id, Json.text(r, "ticket"));
      } else {
        git("checkout", "--ours", "--", path);
        git("add", "--", path);
      }
    }
    gw.mergeApply(id, review("reconcile", ""));
    gw.mergeApply(id, review("finish", ""));
    assertEquals(
      "Ours",
      Json.parse(Files.readString(repo.resolve("workspace.json")))
        .path("name")
        .asText()
    );
    assertTrue(git("status", "--porcelain").isBlank());
  }

  @Test
  void dirtyUntrackedUnownedCustomDriverAndExpiredRefuse() throws Exception {
    setup();
    diverge(false);
    Files.writeString(repo.resolve("unrelated.txt"), "keep");
    assertThrows(Exception.class, () -> review("start", "other"));
    Files.delete(repo.resolve("unrelated.txt"));
    String token = review("start", "other");
    Files.writeString(repo.resolve("workspace.json"), "external");
    assertThrows(Exception.class, () -> gw.mergeApply(id, token));
    git("restore", "workspace.json");
    git("config", "merge.evil.driver", "touch SHOULD_NOT_RUN");
    assertThrows(Exception.class, () -> review("start", "other"));
    assertFalse(Files.exists(repo.resolve("SHOULD_NOT_RUN")));
    git("config", "--remove-section", "merge.evil");
    GitMerge m = new GitMerge(repo);
    var r = m.review("start", "other", "Fixture", "f@example.com", "Merge");
    m.expires = 0;
    assertThrows(Exception.class, () -> m.apply(Json.text(r, "ticket")));
  }

  @Test
  void ignoredFlagsUnrelatedStagedAndSymlinksBlockWithoutDeletion() throws Exception {
    setup();
    diverge(false);
    Files.writeString(repo.resolve(".git/info/exclude"), "ignored-data\n");
    Files.writeString(repo.resolve("ignored-data"), "keep");
    assertThrows(Exception.class, () -> review("start", "other"));
    assertEquals("keep", Files.readString(repo.resolve("ignored-data")));
    Files.delete(repo.resolve("ignored-data"));
    git("update-index", "--assume-unchanged", "workspace.json");
    assertThrows(Exception.class, () -> review("start", "other"));
    git("update-index", "--no-assume-unchanged", "workspace.json");
    Files.writeString(repo.resolve("unrelated"), "staged");
    git("add", "unrelated");
    assertThrows(Exception.class, () -> review("start", "other"));
    assertTrue(git("diff", "--cached", "--name-only").contains("unrelated"));
    git("reset", "HEAD", "unrelated");
    Files.delete(repo.resolve("unrelated"));
    String original = Files.readString(repo.resolve("workspace.json"));
    Files.delete(repo.resolve("workspace.json"));
    Files.createSymbolicLink(repo.resolve("workspace.json"), temp.resolve("private-target"));
    assertThrows(Exception.class, () -> review("start", "other"));
    assertFalse(Files.exists(temp.resolve("private-target")));
    Files.delete(repo.resolve("workspace.json"));
    Files.writeString(repo.resolve("workspace.json"), original);
  }

  @Test
  void hookNeverRunsTargetIsPinnedAndReconcileDoesNotSilentlyRedact() throws Exception {
    setup();
    diverge(false);
    Path hook = repo.resolve(".git/hooks/pre-merge-commit");
    Files.writeString(hook, "#!/bin/sh\ntouch " + repo.resolve("hook-ran") + "\n");
    hook.toFile().setExecutable(true);
    String target = git("rev-parse", "other");
    String token = review("start", "other");
    git("branch", "-f", "other", "main");
    gw.mergeApply(id, token);
    assertEquals(target, Files.readString(repo.resolve(".git/MERGE_HEAD")).trim());
    var w = (ObjectNode) Json.parse(Files.readString(repo.resolve("workspace.json")));
    ((ObjectNode) w.path("requests").get(0)).put("body", "PRIVATE-MERGE");
    Files.writeString(repo.resolve("workspace.json"), w.toString());
    assertThrows(Exception.class, () -> review("reconcile", ""));
    assertTrue(Files.readString(repo.resolve("workspace.json")).contains("PRIVATE-MERGE"));
    gw.mergeApply(id, review("abort", ""));
    assertFalse(Files.exists(repo.resolve("hook-ran")));
  }

  @Test
  void unownedExternalMergeCannotBeDestructivelyAdopted() throws Exception {
    setup();
    diverge(false);
    gw.mergeApply(id, review("start", "other"));
    GitMerge unbound = new GitMerge(repo);
    assertTrue(unbound.status().path("active").asBoolean());
    assertThrows(Exception.class, () ->
      unbound.review("abort", "", "Fixture", "f@example.com", "Abort")
    );
    assertThrows(Exception.class, () ->
      unbound.review("finish", "", "Fixture", "f@example.com", "Finish")
    );
    gw.mergeApply(id, review("abort", ""));
  }

  @Test
  void durableResumeRequiresExplicitExactReviewAndFreshState() throws Exception {
    setup();
    diverge(true);
    gw.mergeApply(id, review("start", "other"));
    GitMerge fresh = new GitMerge(repo);
    assertThrows(Exception.class, () ->
      fresh.review("abort", "", "Fixture", "f@example.com", "Abort")
    );
    var resume = fresh.review("resume", "", "", "", "");
    assertEquals(git("rev-parse", "HEAD"), resume.path("recoveryJournal").path("head").asText());
    assertTrue(resume.path("discardedFiles").toString().contains("<<<<<<<"));
    assertTrue(Files.exists(repo.resolve(".git/intend-merge-review.json")));
    fresh.apply(Json.text(resume, "ticket"));
    assertThrows(Exception.class, () -> fresh.apply(Json.text(resume, "ticket")));
    var abort = fresh.review("abort", "", "Fixture", "f@example.com", "Abort");
    fresh.apply(Json.text(abort, "ticket"));
    assertFalse(Files.exists(repo.resolve(".git/intend-merge-review.json")));
    assertTrue(git("status", "--porcelain").isBlank());
  }

  @Test
  void changedMissingSymlinkOrForgedJournalCannotAutoResume() throws Exception {
    setup();
    diverge(true);
    gw.mergeApply(id, review("start", "other"));
    Path journal = repo.resolve(".git/intend-merge-review.json");
    String original = Files.readString(journal);
    GitMerge fresh = new GitMerge(repo);
    var resume = fresh.review("resume", "", "", "", "");
    Files.writeString(journal, original + " ");
    assertThrows(Exception.class, () -> fresh.apply(Json.text(resume, "ticket")));
    Files.writeString(journal, original.replace(git("rev-parse", "HEAD"), "0".repeat(40)));
    assertThrows(Exception.class, () -> fresh.review("resume", "", "", "", ""));
    Files.delete(journal);
    assertThrows(Exception.class, () -> fresh.review("resume", "", "", "", ""));
    Files.createSymbolicLink(journal, temp.resolve("private"));
    assertThrows(Exception.class, () -> fresh.review("resume", "", "", "", ""));
    assertFalse(Files.exists(temp.resolve("private")));
    Files.delete(journal);
    Files.writeString(journal, original);
    gw.mergeApply(id, review("abort", ""));
  }
}
