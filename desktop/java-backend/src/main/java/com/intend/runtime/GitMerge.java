package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

/** Reviewed local merge lifecycle for dedicated exact-owned collection repositories only. */
final class GitMerge {

  final Path root;
  String managedHead, managedTarget;
  String ticket, fingerprint, action, target, author, email, message;
  long expires;

  GitMerge(Path root) {
    this.root = root;
  }

  String git(String... args) throws Exception {
    var cmd = new ArrayList<>(
      List.of(
        "git",
        "-c",
        "rerere.enabled=false",
        "-c",
        "rerere.autoupdate=false",
        "-C",
        root.toString()
      )
    );
    cmd.addAll(List.of(args));
    return GitWorkspace.run(cmd, root, 30);
  }

  String head() throws Exception {
    return git("rev-parse", "--verify", "HEAD").trim();
  }

  Path marker() throws Exception {
    Path p = Path.of(git("rev-parse", "--git-path", "MERGE_HEAD").trim());
    return p.isAbsolute() ? p : root.resolve(p);
  }

  Path journal() {
    Path p = root.resolve(".git/intend-merge-review.json");
    Json.require(!Files.isSymbolicLink(p), "Merge recovery journal symlink refused");
    return p;
  }

  ObjectNode journalRead() throws Exception {
    Path p = journal();
    Json.require(
      Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS) && Files.size(p) <= 4096,
      "No bounded plain recovery journal;inspect externally"
    );
    JsonNode n = SchemaCheck.parse(DirectoryReadback.read(p, 4096));
    Json.fields(n, Set.of("version", "head", "target", "branch"), "merge recovery journal");
    Json.require(
      n.path("version").asInt() == 1 &&
        Json.text(n, "head").matches("[0-9a-f]{40}") &&
        Json.text(n, "target").matches("[0-9a-f]{40}") &&
        Json.text(n, "branch").length() <= 200,
      "Invalid recovery journal"
    );
    return (ObjectNode) n;
  }

  ObjectNode recovery() throws Exception {
    ObjectNode n = journalRead();
    Json.require(
      !Files.isSymbolicLink(marker()) &&
        Files.isRegularFile(marker(), LinkOption.NOFOLLOW_LINKS) &&
        Files.size(marker()) <= 100 &&
        head().equals(Json.text(n, "head")) &&
        Files.readString(marker()).trim().equals(Json.text(n, "target")) &&
        git("symbolic-ref", "--short", "HEAD").trim().equals(Json.text(n, "branch")),
      "Journal no longer matches exact active merge;external recovery required"
    );
    tree(Json.text(n, "target"));
    return n;
  }

  void journalStart() throws Exception {
    Json.require(
      !Files.exists(journal(), LinkOption.NOFOLLOW_LINKS),
      "Existing recovery journal requires external inspection;not overwritten"
    );
    Store.atomicMeta(
      journal(),
      Json.obj()
        .put("version", 1)
        .put("head", head())
        .put("target", target)
        .put("branch", git("symbolic-ref", "--short", "HEAD").trim())
    );
  }

  static boolean path(String p) {
    return (
      p.equals("workspace.json") ||
      p.equals("intend-directory.json") ||
      p.equals("README.md") ||
      (p.startsWith("requests/") &&
        p.endsWith(".json") &&
        GitWorkspace.validMirrorPath(p) &&
        GitWorkspace.MIRROR_REQUEST.matcher(p.substring(p.lastIndexOf('/') + 1)).matches())
    );
  }

  Set<String> tree(String ref) throws Exception {
    Json.require(ref.matches("[0-9a-f]{40}"), "Full commit required");
    JsonNode marker = SchemaCheck.parse(git("show", ref + ":intend-directory.json"));
    Json.require(
      DirectoryMirror.MARKER.equals(Json.text(marker, "format")) && marker.path("files").isArray(),
      "Commit lacks exact mirror ownership list"
    );
    Set<String> owned = new TreeSet<>();
    for (JsonNode n : marker.path("files")) {
      String p = n.asText();
      Json.require(path(p) && owned.add(p), "Invalid/duplicate owned path");
    }
    Json.require(
      owned.size() <= 2000 && owned.containsAll(Set.of("workspace.json", "intend-directory.json")),
      "Mirror ownership bound/missing root files"
    );
    Set<String> tracked = new TreeSet<>();
    for (String entry : git("ls-tree", "-r", "-z", ref).split("\0")) {
      if (entry.isBlank()) continue;
      int tab = entry.indexOf('\t');
      Json.require(
        tab > 0 && entry.startsWith("100644 blob "),
        "Only plain nonexecutable files supported in merge repository"
      );
      String p = entry.substring(tab + 1);
      Json.require(
        path(p),
        "Dedicated mirror repository required; unrelated tracked files block merge"
      );
      tracked.add(p);
    }
    Json.require(tracked.equals(owned), "Tracked paths differ from exact owned mirror list");
    return owned;
  }

  void guards() throws Exception {
    Json.require(GitWorkspace.checked(root.toString()).equals(root), "Repository path changed");
    Json.require(
      Files.isDirectory(root.resolve(".git"), LinkOption.NOFOLLOW_LINKS) &&
        !Files.isSymbolicLink(root.resolve(".git")),
      "Dedicated ordinary repository required;linked Git directories/worktrees refused"
    );
    String cfg = git("config", "--local", "--includes", "--name-only", "--list");
    for (String key : cfg.split("\n"))
      Json.require(
        !key.toLowerCase(Locale.ROOT).startsWith("filter.") &&
          !key.toLowerCase(Locale.ROOT).startsWith("merge."),
        "Git filters/custom merge configuration unsupported"
      );
    for (String op : List.of("CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply")) {
      Path p = Path.of(git("rev-parse", "--git-path", op).trim());
      Json.require(
        !Files.exists(p.isAbsolute() ? p : root.resolve(p)),
        "Finish other Git operation outside INTEND"
      );
    }
    for (String entry : git("ls-files", "-v", "-z").split("\0"))
      if (!entry.isEmpty()) Json.require(
        entry.charAt(0) != 'S' && !Character.isLowerCase(entry.charAt(0)),
        "Skip-worktree/assume-unchanged flags block merge operations"
      );
    Json.require(
      git("ls-files", "--others", "--exclude-standard", "-z").isEmpty(),
      "Untracked files block merge operation"
    );
    Json.require(
      git("ls-files", "--others", "--ignored", "--exclude-standard", "-z").isEmpty(),
      "Ignored files block merge operation"
    );
  }

  String state() throws Exception {
    guards();
    Set<String> allowed = new TreeSet<>(tree(head()));
    if (Files.exists(marker())) {
      String other = Files.readString(marker()).trim();
      allowed.addAll(tree(other));
      try {
        allowed.addAll(canonical().keySet());
      } catch (Exception invalid) {
        /* unresolved workspace can only touch parent-owned paths */
      }
    }
    for (String p : trackedPaths())
      Json.require(
        allowed.contains(p),
        "Staged path is not owned by merge parents or reviewed canonical workspace"
      );
    MessageDigest hash = MessageDigest.getInstance("SHA-256");
    hash.update(head().getBytes(StandardCharsets.UTF_8));
    if (Files.exists(journal(), LinkOption.NOFOLLOW_LINKS)) {
      journalRead();
      hash.update(Files.readAllBytes(journal()));
    }
    hash.update(git("symbolic-ref", "--short", "HEAD").getBytes(StandardCharsets.UTF_8));
    hash.update(git("ls-files", "--stage", "-z").getBytes(StandardCharsets.UTF_8));
    if (Files.exists(marker())) {
      Json.require(
        !Files.isSymbolicLink(marker()) && Files.size(marker()) <= 100,
        "Invalid merge state file"
      );
      hash.update(Files.readAllBytes(marker()));
    }
    Set<String> files = new TreeSet<>();
    for (String p : git("ls-files", "-z").split("\0")) if (!p.isBlank()) files.add(p);
    long bytes = 0;
    for (String p : files) {
      Json.require(path(p), "Only owned mirror paths supported");
      Path file = root.resolve(p);
      for (Path c = file; c != null && c.startsWith(root); c = c.getParent()) Json.require(
        !Files.isSymbolicLink(c),
        "Mirror symlink refused"
      );
      hash.update(p.getBytes(StandardCharsets.UTF_8));
      if (Files.exists(file)) {
        Json.require(
          Files.isRegularFile(file) && Files.size(file) <= 4 * 1024 * 1024,
          "Mirror file size/type unsupported"
        );
        byte[] b = Files.readAllBytes(file);
        bytes += b.length;
        Json.require(bytes <= 20 * 1024 * 1024, "Merge workspace exceeds20MB");
        hash.update((byte) 1);
        hash.update(b);
      } else hash.update((byte) 0);
    }
    return HexFormat.of().formatHex(hash.digest());
  }

  ObjectNode status() throws Exception {
    ObjectNode out = Json.obj()
      .put("active", Files.exists(marker()))
      .put("head", head())
      .put("branch", git("symbolic-ref", "--short", "HEAD").trim());
    ArrayNode changes = Json.arr();
    for (String line : git("status", "--porcelain").split("\n"))
      if (!line.isBlank()) changes.add(line);
    out.set("changes", changes);
    return out.put(
      "notice",
      "Local dedicated-mirror merge only. Active INTEND data and credentials unchanged. Review local workspace.json import separately."
    );
  }

  ObjectNode review(
    String kind,
    String branch,
    String who,
    String mail,
    String msg
  ) throws Exception {
    ticket = null;
    guards();
    String h = head();
    tree(h);
    boolean active = Files.exists(marker());
    Json.require(
      Set.of("start", "resume", "reconcile", "finish", "abort").contains(kind),
      "Unknown merge operation"
    );
    ArrayNode changes = Json.arr();
    String extra = "";
    if (kind.equals("start")) {
      identity(who, mail, msg);
      Json.require(
        !Files.exists(journal(), LinkOption.NOFOLLOW_LINKS),
        "Existing recovery journal must be inspected externally before starting another merge"
      );
      Json.require(
        !active && git("status", "--porcelain").isBlank(),
        "Merge start needs clean repository and no merge in progress"
      );
      Json.require(
        branch.matches("[A-Za-z0-9][A-Za-z0-9._/-]{0,99}") &&
          !branch.contains("..") &&
          !branch.endsWith(".lock"),
        "Plain local branch required"
      );
      git("check-ref-format", "--branch", branch);
      extra = git("rev-parse", "--verify", "refs/heads/" + branch).trim();
      Json.require(!h.equals(extra), "Target already equals current HEAD");
      tree(extra);
      String base = git("merge-base", h, extra).trim();
      tree(base);
      Json.require(!git("rev-list", h + ".." + extra).isBlank(), "Target is already merged");
      for (String p : git("diff", "--name-only", h, extra).split("\n"))
        if (!p.isBlank()) changes.add(p);
    } else if (kind.equals("resume")) {
      Json.require(active, "No local merge in progress");
      ObjectNode saved = recovery();
      extra = Json.text(saved, "target");
    } else {
      Json.require(active, "No local merge in progress");
      Json.require(
        managedHead != null && managedHead.equals(h),
        "This merge was not started in this linked INTEND session or HEAD changed. Inspect/finish outside INTEND;destructive recovery is not assumed"
      );
      String merge = Files.readString(marker()).trim();
      Json.require(merge.matches("[0-9a-f]{40}"), "Only one merge head supported");
      Json.require(merge.equals(managedTarget), "Merge target changed outside this workflow");
      tree(merge);
      if (Files.exists(journal(), LinkOption.NOFOLLOW_LINKS)) recovery();
      if (!kind.equals("abort")) {
        String unmerged = git("diff", "--name-only", "--diff-filter=U").trim();
        Json.require(
          unmerged.isBlank() ||
            (kind.equals("reconcile") && unmerged.equals("intend-directory.json")),
          "Resolve every workspace/request conflict first using reviewed local JSON resolution; canonical reconciliation can replace only the conflicted ownership marker"
        );
        Map<String, byte[]> canonical = canonical();
        if (kind.equals("reconcile")) {
          for (var e : canonical.entrySet())
            if (
              !Files.exists(root.resolve(e.getKey())) ||
              !Arrays.equals(Files.readAllBytes(root.resolve(e.getKey())), e.getValue())
            ) changes.add(e.getKey());
          for (String p : trackedPaths()) if (!canonical.containsKey(p)) changes.add(p);
        } else {
          Json.require(
            consistent(canonical),
            "Workspace/request mirrors inconsistent. Review and apply canonical workspace reconciliation first"
          );
          identity(who, mail, msg);
        }
      }
    }
    action = kind;
    target = extra;
    author = who;
    email = mail;
    message = msg;
    fingerprint = state();
    ticket = UUID.randomUUID().toString();
    expires = System.currentTimeMillis() + 120000;
    ObjectNode out = Json.obj()
      .put("ticket", ticket)
      .put("action", kind)
      .put("branch", git("symbolic-ref", "--short", "HEAD").trim())
      .put("head", h)
      .put("target", extra)
      .put("expiresAt", expires)
      .put("author", who)
      .put("email", mail)
      .put("message", msg);
    if (kind.equals("abort") || kind.equals("finish") || kind.equals("resume")) {
      changes.removeAll();
      for (String line : git("status", "--porcelain", "--untracked-files=no").split("\n"))
        if (!line.isBlank()) changes.add(line);
    }
    out.set("paths", changes);
    if (kind.equals("resume")) out.set("recoveryJournal", recovery());
    if (kind.equals("abort") || kind.equals("resume")) {
      out.put(
        "stagedDiff",
        git(
          "diff",
          "--cached",
          "--no-ext-diff",
          "--no-textconv",
          "--no-color",
          "--no-renames",
          "--unified=3"
        )
      );
      out.put(
        "unstagedDiff",
        git("diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames", "--unified=3")
      );
      ArrayNode discard = Json.arr();
      for (String line : git("status", "--porcelain", "--untracked-files=no").split("\n"))
        if (!line.isBlank()) {
          Json.require(line.length() > 3, "Invalid tracked status");
          String p = line.substring(3);
          Json.require(path(p), "Noncanonical discard path");
          Path f = root.resolve(p);
          ObjectNode file = Json.obj().put("path", p).put("state", line.substring(0, 2));
          if (Files.exists(f)) file.put(
            "workingContent",
            DirectoryReadback.read(f, 4 * 1024 * 1024)
          );
          else file.put("workingMissing", true);
          discard.add(file);
        }
      out.set("discardedFiles", discard);
    }
    if (kind.equals("finish")) out.put(
      "diff",
      git(
        "diff",
        "--cached",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--no-renames",
        "--unified=3"
      )
    );
    if (kind.equals("reconcile")) out.put(
      "workspace",
      DirectoryReadback.read(root.resolve("workspace.json"), 4 * 1024 * 1024)
    );
    return out.put(
      "notice",
      switch (kind) {
        case "resume" -> "Explicitly adopt only this journal-matching local merge into this session. Journal is local metadata,not proof of who started it. Review exact HEAD/target/branch,current tracked content and staged/unstaged diffs. No file/index/commit/remote changes. Finish/reconcile/abort each require a new review.";
        case "start" -> "Merge exact target commit into this branch with --no-ff --no-commit. Local files/index change; conflicts may remain. No automatic commit. No remote or active workspace change.";
        case "reconcile" -> "Use reviewed workspace.json as authoritative. Rewrite redacted request mirrors and ownership marker; remove obsolete owned request files; stage exact canonical mirror. Workspace content must already be portable. No commit or active workspace change. Review workspace.json contents before approval.";
        case "abort" -> "Discard ALL current merge resolutions and staged/unstaged tracked changes with reset --hard HEAD, restoring pre-merge clean HEAD. No recovery of discarded resolutions is promised. Refuses untracked/ignored files and stale state.";
        default -> "Commit the entire dedicated mirror merge index using this reviewed author/message. Two parents retained. No remote or active workspace change.";
      }
    );
  }

  Set<String> trackedPaths() throws Exception {
    Set<String> out = new TreeSet<>();
    for (String p : git("ls-files", "-z").split("\0"))
      if (!p.isBlank()) {
        Json.require(path(p), "Unowned tracked path");
        out.add(p);
      }
    return out;
  }

  Map<String, byte[]> canonical() throws Exception {
    JsonNode workspace = SchemaCheck.parse(
      DirectoryReadback.read(root.resolve("workspace.json"), 4 * 1024 * 1024)
    );
    Json.validateWorkspace(workspace);
    Json.require(
      workspace.equals(DirectoryMirror.portable(workspace)),
      "Workspace must be portable/redacted before reconciliation; private values cannot be silently stripped"
    );
    Map<String, byte[]> files = new TreeMap<>();
    files.put("workspace.json", GitWorkspace.pretty(workspace));
    for (JsonNode r : workspace.path("requests")) {
      StringBuilder p = new StringBuilder("requests");
      for (String part : Json.text(r, "collection").split("/"))
        if (!part.isBlank()) p.append('/').append(DirectoryMirror.slug(part));
      p.append('/')
        .append(DirectoryMirror.slug(Json.text(r, "name")))
        .append('-')
        .append(HexFormatHolder.sha(Json.text(r, "id")))
        .append(".json");
      Json.require(
        files.put(p.toString(), GitWorkspace.pretty(r)) == null,
        "Duplicate canonical mirror path"
      );
    }
    if (trackedPaths().contains("README.md")) {
      Json.require(
        Arrays.equals(Files.readAllBytes(root.resolve("README.md")), GitWorkspace.README_BYTES),
        "Modified README needs external resolution"
      );
      files.put("README.md", GitWorkspace.README_BYTES);
    }
    ArrayNode paths = Json.arr();
    TreeSet<String> all = new TreeSet<>(files.keySet());
    all.add("intend-directory.json");
    all.forEach(paths::add);
    files.put(
      "intend-directory.json",
      GitWorkspace.pretty(
        Json.obj()
          .put("format", DirectoryMirror.MARKER)
          .put("revision", DirectoryMirror.revision(workspace))
          .set("files", paths)
      )
    );
    return files;
  }

  boolean consistent(Map<String, byte[]> canonical) throws Exception {
    if (!trackedPaths().equals(canonical.keySet())) return false;
    for (var e : canonical.entrySet())
      if (
        !Files.exists(root.resolve(e.getKey())) ||
        !Arrays.equals(Files.readAllBytes(root.resolve(e.getKey())), e.getValue())
      ) return false;
    return git("diff", "--name-only").isBlank();
  }

  static void identity(String name, String email, String message) {
    Json.require(
      name != null &&
        !name.isBlank() &&
        name.length() <= 100 &&
        !name.matches(".*[<>\\p{Cntrl}].*"),
      "Printable author name required"
    );
    Json.require(
      email != null &&
        email.matches("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}") &&
        email.length() <= 200,
      "Author email invalid"
    );
    Json.require(
      message != null &&
        !message.isBlank() &&
        message.length() <= 200 &&
        !message.matches(".*[\\p{Cntrl}].*"),
      "Printable merge message required"
    );
  }

  ObjectNode apply(String id) throws Exception {
    Json.require(ticket != null && ticket.equals(id), "Review merge operation first");
    ticket = null;
    Json.require(
      System.currentTimeMillis() < expires && fingerprint.equals(state()),
      "Merge state changed or review expired. Review again"
    );
    String operation = action;
    String fingerprintHead = managedHead,
      fingerprintTarget = managedTarget;
    if (operation.equals("resume")) {
      ObjectNode n = recovery();
      managedHead = Json.text(n, "head");
      managedTarget = Json.text(n, "target");
    } else if (operation.equals("start")) {
      journalStart();
      try {
        git(
          "-c",
          "user.name=" + author,
          "-c",
          "user.email=" + email,
          "merge",
          "--no-ff",
          "--no-commit",
          "--no-edit",
          target
        );
        managedHead = head();
        managedTarget = target;
      } catch (Exception error) {
        if (!Files.exists(marker())) throw error;
        managedHead = head();
        managedTarget = target;
        return status().put("outcome", "merge-stopped-inspect-conflicts");
      }
    } else if (operation.equals("abort")) git("reset", "--hard", head());
    else if (operation.equals("reconcile")) {
      Map<String, byte[]> canonical = canonical();
      for (String p : trackedPaths())
        if (!canonical.containsKey(p)) Files.deleteIfExists(root.resolve(p));
      for (var e : canonical.entrySet()) {
        Path dest = root.resolve(e.getKey());
        for (Path c = dest; c != null && c.startsWith(root); c = c.getParent()) Json.require(
          !Files.isSymbolicLink(c),
          "Symlink collision"
        );
        Json.require(!Files.exists(dest) || Files.isRegularFile(dest), "Non-file collision");
        Files.createDirectories(dest.getParent());
        Files.write(dest, e.getValue());
        Store.privateFile(dest);
      }
      List<String> cmd = new ArrayList<>(List.of("add", "-A", "--"));
      cmd.addAll(canonical.keySet());
      for (String p : trackedPaths()) if (!canonical.containsKey(p)) cmd.add(p);
      git(cmd.toArray(String[]::new));
    } else {
      Json.require(consistent(canonical()), "Mirrors changed after review");
      git(
        "-c",
        "user.name=" + author,
        "-c",
        "user.email=" + email,
        "commit",
        "--no-verify",
        "-m",
        message
      );
    }
    if (operation.equals("finish") || operation.equals("abort")) {
      managedHead = null;
      managedTarget = null;
      if (Files.exists(journal(), LinkOption.NOFOLLOW_LINKS)) {
        ObjectNode saved = journalRead();
        Json.require(
          Json.text(saved, "head").equals(fingerprintHead) &&
            Json.text(saved, "target").equals(fingerprintTarget),
          "Recovery journal changed;not removed"
        );
        Files.delete(journal());
      }
      Store.forceDirectory(root.resolve(".git"));
    }
    return status().put("outcome", operation + "-completed");
  }
}
