package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

/** Git-native collections: explicit user-operated local commits of the readable redacted collection mirror.
    Local only: only fixed local subcommands (rev-parse/ls-tree/show/hash-object/branch/status/init/add/commit/log/diff) are invoked;
    no remotes, network, push, fetch, clone, config writes or hooks. Child git processes inherit the isolated environment from
    GitImport (no GIT_*, /dev/null config, no prompts). Writes are confined to the owned mirror set: workspace.json,
    intend-directory.json, requests/*.json and (only when INTEND created it) README.md.
    Ownership: intend-directory.json records the exact mirror file list at every commit. A mirror path may be created or
    overwritten only when it does not exist, or when the previous collection commit owns it and its disk content still matches
    that commit; anything else is a collision that blocks the commit with the paths named. Only exact mirror paths are staged,
    so pre-staged or untracked user work elsewhere (including other files under requests/) is never committed or deleted. */
final class GitWorkspace {

  static final Set<String> MIRROR_ROOTS = Set.of(
    "workspace.json",
    "intend-directory.json",
    "README.md",
    "requests"
  );
  static final java.util.regex.Pattern MIRROR_REQUEST = java.util.regex.Pattern.compile(
    ".+-[0-9a-f]{16}\\.json"
  );
  static final byte[] README_BYTES =
    "# INTEND collection mirror\n\nReadable request files committed from an INTEND review. workspace.json opens in INTEND. Do not commit private values; this mirror already omits secrets, bodies, notes, variables and captures.\n".getBytes(
      StandardCharsets.UTF_8
    );
  Path root;
  private String rootKey;
  private String reviewedPlan;

  static Path checked(String raw) throws Exception {
    Json.require(
      raw != null && !raw.isBlank() && raw.length() <= 4096,
      "Choose a local absolute repository folder"
    );
    Path requested = Path.of(raw);
    Json.require(requested.isAbsolute(), "Repository folder must be absolute");
    for (Path c = requested.normalize(); c != null; c = c.getParent()) Json.require(
      !Files.isSymbolicLink(c),
      "Symbolic-link paths are not accepted for a Git workspace"
    );
    Path real = requested.toRealPath();
    Json.require(
      Files.isDirectory(real) && !Files.isSymbolicLink(requested),
      "Choose a real repository folder"
    );
    Json.require(
      !real.equals(real.getRoot()) && !real.equals(Path.of(System.getProperty("user.home"))),
      "Choose a dedicated repository folder, not a home or filesystem root"
    );
    for (Path c = real; c != null; c = c.getParent()) Json.require(
      !Files.isSymbolicLink(c),
      "Symbolic-link paths are not accepted for a Git workspace"
    );
    return real;
  }

  static String run(List<String> command, Path dir, int seconds) throws Exception {
    ArrayList<String> isolated = new ArrayList<>(command);
    isolated.addAll(
      1,
      List.of(
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "commit.gpgsign=false"
      )
    );
    ProcessBuilder pb = new ProcessBuilder(isolated).redirectErrorStream(true);
    pb.environment().clear();
    pb.environment().putAll(GitImport.childEnv(System.getenv(), Map.of()));
    if (dir != null) pb.directory(dir.toFile());
    Process p = pb.start();
    var reading = CompletableFuture.supplyAsync(() -> {
      try {
        return p.getInputStream().readNBytes(262145);
      } catch (IOException error) {
        throw new CompletionException(error);
      }
    });
    boolean alive = p.waitFor(seconds, TimeUnit.SECONDS);
    if (!alive) {
      p.descendants().forEach(ProcessHandle::destroyForcibly);
      p.destroyForcibly();
      throw new IllegalArgumentException(
        "Local Git operation timed out. Nothing was changed remotely; review the repository state before retrying."
      );
    }
    String output = new String(reading.get(2, TimeUnit.SECONDS), StandardCharsets.UTF_8);
    Json.require(output.length() <= 262144, "Git output bound");
    if (p.exitValue() != 0) {
      String detail = output.replaceAll("\\s+", " ").strip();
      throw new IllegalArgumentException(
        "Local Git operation failed: " + detail.substring(0, Math.min(300, detail.length()))
      );
    }
    return output;
  }

  static boolean inside(Path dir) {
    try {
      ProcessBuilder pb = new ProcessBuilder(
        "git",
        "-C",
        dir.toString(),
        "rev-parse",
        "--is-inside-work-tree"
      ).redirectErrorStream(true);
      pb.environment().clear();
      pb.environment().putAll(GitImport.childEnv(System.getenv(), Map.of()));
      Process p = pb.start();
      boolean done = p.waitFor(15, TimeUnit.SECONDS);
      if (!done) {
        p.descendants().forEach(ProcessHandle::destroyForcibly);
        p.destroyForcibly();
      }
      return done && p.exitValue() == 0;
    } catch (Exception e) {
      return false;
    }
  }

  static String branch(Path dir) throws Exception {
    String name = run(
      List.of("git", "-C", dir.toString(), "branch", "--show-current"),
      dir,
      15
    ).trim();
    if (name.isEmpty()) name = run(
      List.of("git", "-C", dir.toString(), "rev-parse", "--short", "HEAD"),
      dir,
      15
    ).trim();
    Json.require(name.length() <= 200, "Branch name bound");
    return name.isEmpty() ? "unborn" : name;
  }

  synchronized ObjectNode link(String raw) throws Exception {
    close();
    Path real = checked(raw);
    boolean repo = inside(real);
    ObjectNode out = Json.obj().put("path", real.toString()).put("repository", repo);
    if (repo) {
      Json.require(
        run(List.of("git", "-C", real.toString(), "rev-parse", "--show-toplevel"), real, 15)
          .trim()
          .equals(real.toString()),
        "Link the repository root, not a subdirectory"
      );
      out.put("branch", branch(real));
      out.put("mirrorStatus", statusLines(real).size());
    }
    root = real;
    rootKey = UUID.randomUUID().toString();
    out.put("rootId", rootKey);
    return out;
  }

  synchronized ObjectNode init(String id) throws Exception {
    requireRoot(id);
    Json.require(!inside(root), "Folder is already a Git repository");
    run(List.of("git", "-C", root.toString(), "init", "-b", "main"), root, 30);
    return Json.obj().put("repository", true).put("branch", branch(root));
  }

  private void requireRoot(String id) {
    Json.require(
      root != null && rootKey.equals(id),
      "Stale or unknown Git workspace. Link the repository again."
    );
  }

  static ArrayList<String> statusLines(Path dir) throws Exception {
    String out = run(
      List.of(
        "git",
        "-C",
        dir.toString(),
        "status",
        "--porcelain",
        "--",
        "workspace.json",
        "intend-directory.json",
        "README.md",
        "requests"
      ),
      dir,
      15
    );
    ArrayList<String> lines = new ArrayList<>();
    for (String line : out.split("\n")) {
      if (!line.isBlank()) {
        Json.require(lines.size() < 2000, "Repository status bound");
        lines.add(line);
      }
    }
    return lines;
  }

  synchronized ObjectNode status(String id) throws Exception {
    requireRoot(id);
    Json.require(inside(root), "Linked folder is no longer a Git repository");
    ArrayNode changes = Json.arr();
    for (String line : statusLines(root)) changes.add(line);
    return Json.obj()
      .put("repository", true)
      .put("branch", branch(root))
      .set("mirrorChanges", changes);
  }

  // ---- mirror planning (read-only; shared by preview and commit) ----
  static final class Plan {

    final TreeMap<String, byte[]> writes = new TreeMap<>();
    final TreeSet<String> deletes = new TreeSet<>();
    final ArrayNode changes = Json.arr();
    final ArrayNode collisions = Json.arr();
    int changeTotal;
    int collisionTotal;

    void change(String path, String kind) {
      changeTotal++;
      if (changes.size() < 200) changes.add(Json.obj().put("path", path).put("kind", kind));
    }

    void collision(String path, String reason) {
      collisionTotal++;
      if (collisions.size() < 50) collisions.add(
        Json.obj().put("path", path).put("reason", reason)
      );
    }
  }

  static boolean validMirrorPath(String p) {
    if (
      p == null ||
      p.isBlank() ||
      p.length() > 512 ||
      p.startsWith("/") ||
      p.contains("\\") ||
      p.contains("\0")
    ) return false;
    for (String part : p.split("/"))
      if (part.isBlank() || part.equals(".") || part.equals("..")) return false;
    if (
      p.equals("workspace.json") || p.equals("intend-directory.json") || p.equals("README.md")
    ) return true;
    return p.startsWith("requests/") && p.endsWith(".json");
  }

  private boolean hasHead() throws Exception {
    ProcessBuilder pb = new ProcessBuilder(
      "git",
      "-C",
      root.toString(),
      "rev-parse",
      "--verify",
      "HEAD"
    );
    pb.environment().clear();
    pb.environment().putAll(GitImport.childEnv(System.getenv(), Map.of()));
    pb.redirectErrorStream(true);
    Process p = pb.start();
    p.getInputStream().readAllBytes();
    return p.waitFor(15, TimeUnit.SECONDS) && p.exitValue() == 0;
  }

  private Set<String> headTracked() throws Exception {
    if (!hasHead()) return Set.of();
    String out = run(
      List.of(
        "git",
        "-C",
        root.toString(),
        "ls-tree",
        "-r",
        "--name-only",
        "-z",
        "HEAD",
        "--",
        "workspace.json",
        "intend-directory.json",
        "README.md",
        "requests"
      ),
      root,
      15
    );
    Set<String> tracked = new TreeSet<>();
    for (String p : out.split("\0")) if (validMirrorPath(p)) tracked.add(p);
    return tracked;
  }

  /** Write HEAD's version of path to dest; returns false when the path is not in HEAD. Binary-safe. */
  private boolean headToTemp(String path, Path dest) throws Exception {
    ProcessBuilder pb = new ProcessBuilder("git", "-C", root.toString(), "show", "HEAD:" + path);
    pb.environment().clear();
    pb.environment().putAll(GitImport.childEnv(System.getenv(), Map.of()));
    pb.redirectOutput(dest.toFile());
    pb.redirectErrorStream(false);
    Process p = pb.start();
    boolean done = p.waitFor(15, TimeUnit.SECONDS);
    if (!done) {
      p.descendants().forEach(ProcessHandle::destroyForcibly);
      p.destroyForcibly();
    }
    return done && p.exitValue() == 0 && Files.isRegularFile(dest);
  }

  private Set<String> ownedPaths(Set<String> tracked) throws Exception {
    Set<String> owned = new TreeSet<>();
    if (!tracked.contains("intend-directory.json")) return owned;
    boolean parsed = false;
    try {
      Path markerTmp = Files.createTempFile("intend-marker-", ".json");
      try {
        if (headToTemp("intend-directory.json", markerTmp)) {
          JsonNode marker = Json.M.readTree(Files.readAllBytes(markerTmp));
          if (DirectoryMirror.MARKER.equals(Json.text(marker, "format"))) {
            if (marker.path("files").isArray()) {
              for (JsonNode f : marker.path("files")) {
                String p = f.asText("");
                if (validMirrorPath(p) && tracked.contains(p)) owned.add(p);
              }
              parsed = true;
            }
          }
        }
      } finally {
        Files.deleteIfExists(markerTmp);
      }
    } catch (Exception ignore) {}
    if (!parsed) {
      owned.clear();
    }
    return owned;
  }

  private boolean safeTarget(Path disk) {
    for (Path c = disk; c != null && c.startsWith(root); c = c.getParent()) {
      if (Files.isSymbolicLink(c)) return false;
      if (
        Files.exists(c, LinkOption.NOFOLLOW_LINKS) &&
        !c.equals(disk) &&
        !Files.isDirectory(c, LinkOption.NOFOLLOW_LINKS)
      ) return false;
    }
    return (
      !Files.exists(disk, LinkOption.NOFOLLOW_LINKS) ||
      Files.isRegularFile(disk, LinkOption.NOFOLLOW_LINKS)
    );
  }

  static byte[] pretty(JsonNode node) throws Exception {
    return Json.M.writerWithDefaultPrettyPrinter().writeValueAsBytes(node);
  }

  private Plan plan(ObjectNode clean, String revision) throws Exception {
    Set<String> tracked = headTracked();
    Set<String> owned = ownedPaths(tracked);
    Path tmp = Files.createTempDirectory("intend-git-plan-");
    try {
      TreeMap<String, byte[]> mirror = new TreeMap<>();
      mirror.put("workspace.json", pretty(clean));
      for (JsonNode r : clean.path("requests")) {
        StringBuilder path = new StringBuilder("requests");
        for (String part : Json.text(r, "collection").split("/"))
          if (!part.isBlank()) path.append('/').append(DirectoryMirror.slug(part));
        path
          .append('/')
          .append(DirectoryMirror.slug(Json.text(r, "name")))
          .append('-')
          .append(HexFormatHolder.sha(Json.text(r, "id")))
          .append(".json");
        mirror.put(path.toString(), pretty(r));
      }
      boolean readmeOurs = !Files.exists(root.resolve("README.md")) || owned.contains("README.md");
      if (readmeOurs) mirror.put("README.md", README_BYTES);
      TreeSet<String> deleteCandidates = new TreeSet<>();
      for (String p : owned)
        if (p.startsWith("requests/") && !mirror.containsKey(p)) deleteCandidates.add(p);
      TreeSet<String> finalFiles = new TreeSet<>(mirror.keySet());
      finalFiles.add("intend-directory.json");
      ArrayNode files = Json.arr();
      for (String p : finalFiles) files.add(p);
      mirror.put(
        "intend-directory.json",
        pretty(
          Json.obj()
            .put("format", DirectoryMirror.MARKER)
            .put("revision", revision)
            .set("files", files)
        )
      );
      Plan plan = new Plan();
      String staged = run(
        List.of("git", "-C", root.toString(), "diff", "--cached", "--name-only", "-z"),
        root,
        15
      );
      Set<String> mirrorPaths = new TreeSet<>(mirror.keySet());
      mirrorPaths.addAll(owned);
      for (String p : staged.split("\0"))
        if (mirrorPaths.contains(p)) plan.collision(
          p,
          "has pre-staged work; commit or unstage it outside INTEND before review"
        );
      Path headTmp = tmp.resolve("head");
      Path newTmp = tmp.resolve("new");
      for (var e : mirror.entrySet()) {
        String p = e.getKey();
        byte[] bytes = e.getValue();
        Path disk = root.resolve(p);
        Json.require(disk.normalize().startsWith(root), "Mirror path escape");
        if (!safeTarget(disk)) {
          plan.collision(p, "has a symbolic-link or non-file path component");
          continue;
        }
        boolean onDisk = Files.isRegularFile(disk, LinkOption.NOFOLLOW_LINKS);
        boolean atHead = tracked.contains(p);
        if (onDisk && !owned.contains(p)) {
          plan.collision(p, "exists already and is not part of a previous collection commit");
          continue;
        }
        if (!onDisk && atHead && !owned.contains(p)) {
          plan.collision(p, "is tracked in the repository but was deleted outside INTEND");
          continue;
        }
        if (atHead) {
          if (!headToTemp(p, headTmp)) {
            plan.collision(p, "could not be compared with the last collection commit");
            continue;
          }
          if (!onDisk || Files.mismatch(disk, headTmp) != -1) {
            plan.collision(p, "was changed outside INTEND since the last collection commit");
            continue;
          }
          Files.write(newTmp, bytes);
          if (Files.mismatch(newTmp, headTmp) == -1) continue;
          plan.change(p, "changed");
        } else plan.change(p, "new");
        plan.writes.put(p, bytes);
      }
      for (String p : deleteCandidates) {
        Path disk = root.resolve(p);
        if (!safeTarget(disk)) {
          plan.collision(p, "has a symbolic-link or non-file path component");
          continue;
        }
        if (Files.isRegularFile(disk)) {
          if (!headToTemp(p, headTmp) || Files.mismatch(disk, headTmp) != -1) {
            plan.collision(p, "was changed outside INTEND; not removed");
            continue;
          }
        }
        plan.deletes.add(p);
        plan.change(p, "deleted");
      }
      return plan;
    } finally {
      try (var walk = Files.walk(tmp)) {
        for (Path p : walk.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(p);
      }
    }
  }

  private String planFingerprint(Plan plan, String revision) throws Exception {
    java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
    digest.update(
      (
        revision +
        "\n" +
        branch(root) +
        "\n" +
        (hasHead()
          ? run(List.of("git", "-C", root.toString(), "rev-parse", "HEAD"), root, 15)
          : "unborn")
      ).getBytes(StandardCharsets.UTF_8)
    );
    for (var e : plan.writes.entrySet()) {
      digest.update(e.getKey().getBytes(StandardCharsets.UTF_8));
      digest.update(e.getValue());
    }
    for (String p : plan.deletes) digest.update(("delete:" + p).getBytes(StandardCharsets.UTF_8));
    digest.update(plan.collisions.toString().getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  private void refuseFilters() throws Exception {
    String config = run(
      List.of(
        "git",
        "-C",
        root.toString(),
        "config",
        "--local",
        "--includes",
        "--name-only",
        "--list"
      ),
      root,
      15
    );
    for (String key : config.split("\n"))
      Json.require(
        !key.toLowerCase(Locale.ROOT).startsWith("filter."),
        "Repositories with local Git filters are not supported for collection commits. Use a dedicated repository without filters."
      );
  }

  synchronized ObjectNode preview(String id, JsonNode workspace) throws Exception {
    requireRoot(id);
    Json.require(inside(root), "Linked folder is no longer a Git repository");
    Json.validateWorkspace(workspace);
    String revision = DirectoryMirror.revision(workspace);
    Plan plan = plan(DirectoryMirror.portable(workspace), revision);
    ObjectNode out = Json.obj()
      .put("revision", revision)
      .put("requests", workspace.path("requests").size())
      .put("branch", branch(root));
    reviewedPlan = planFingerprint(plan, revision);
    out.set("changes", plan.changes);
    out.put("changesTotal", plan.changeTotal);
    out.set("collisions", plan.collisions);
    out.put("collisionsTotal", plan.collisionTotal);
    out.put(
      "privacy",
      "The commit writes the reviewed redacted mirror only: secrets, bodies, notes, GraphQL variables, captures and URL queries are omitted. Paths and ordinary values may still be private. Only the listed mirror paths are written; pre-existing or externally changed files block the commit. Local commit only - no push, remote or cloud sync."
    );
    return out;
  }

  synchronized ObjectNode commit(
    String id,
    JsonNode workspace,
    String message,
    String authorName,
    String authorEmail,
    String expectedRevision
  ) throws Exception {
    requireRoot(id);
    Json.require(inside(root), "Linked folder is no longer a Git repository");
    Json.validateWorkspace(workspace);
    Json.require(
      message != null &&
        !message.isBlank() &&
        message.length() <= 200 &&
        !message.matches(".*[\\p{Cntrl}&&[^\\t]].*"),
      "Commit message needs 1-200 printable characters"
    );
    Json.require(
      authorName != null &&
        !authorName.isBlank() &&
        authorName.length() <= 100 &&
        !authorName.matches(".*[<>\\p{Cntrl}].*"),
      "Author name needs 1-100 printable characters"
    );
    Json.require(
      authorEmail != null &&
        authorEmail.matches("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}") &&
        authorEmail.length() <= 200,
      "Author email looks invalid"
    );
    String revision = DirectoryMirror.revision(workspace);
    Json.require(
      revision.equals(expectedRevision),
      "Workspace changed after commit review. Review again."
    );
    Plan plan = plan(DirectoryMirror.portable(workspace), revision);
    if (plan.collisionTotal > 0) {
      StringBuilder list = new StringBuilder();
      for (JsonNode c : plan.collisions) {
        if (list.length() > 0) list.append("; ");
        list.append(Json.text(c, "path")).append(" (").append(Json.text(c, "reason")).append(")");
        if (list.length() > 600) {
          list.append("...");
          break;
        }
      }
      Json.require(
        false,
        "Pre-existing or externally changed files block the collection commit: " +
          list +
          ". Move or restore them outside INTEND, then review again. Nothing was written."
      );
    }
    Json.require(plan.changeTotal > 0, "No collection changes to commit");
    Json.require(
      reviewedPlan != null && reviewedPlan.equals(planFingerprint(plan, revision)),
      "Repository or commit plan changed after review. Review again."
    );
    refuseFilters();
    for (var e : plan.writes.entrySet()) {
      Path dest = root.resolve(e.getKey());
      Files.createDirectories(dest.getParent());
      Files.write(dest, e.getValue());
      Store.privateFile(dest);
    }
    for (String p : plan.deletes) Files.deleteIfExists(root.resolve(p));
    ArrayList<String> paths = new ArrayList<>(plan.writes.keySet());
    paths.addAll(plan.deletes);
    ArrayList<String> add = new ArrayList<>(
      List.of("git", "-C", root.toString(), "add", "-A", "--")
    );
    add.addAll(paths);
    run(add, root, 30);
    ArrayList<String> diffCmd = new ArrayList<>(
      List.of("git", "-C", root.toString(), "diff", "--cached", "--quiet", "--")
    );
    diffCmd.addAll(paths);
    ProcessBuilder check = new ProcessBuilder(diffCmd);
    check.environment().clear();
    check.environment().putAll(GitImport.childEnv(System.getenv(), Map.of()));
    Process cp = check.start();
    cp.getInputStream().readAllBytes();
    cp.getErrorStream().readAllBytes();
    Json.require(cp.waitFor(30, TimeUnit.SECONDS), "Git staged check timed out");
    Json.require(cp.exitValue() == 1, "No collection changes to commit");
    ArrayList<String> commitCmd = new ArrayList<>(
      List.of(
        "git",
        "-C",
        root.toString(),
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "user.name=" + authorName,
        "-c",
        "user.email=" + authorEmail,
        "commit",
        "--no-verify",
        "-m",
        message,
        "--"
      )
    );
    commitCmd.addAll(paths);
    run(commitCmd, root, 30);
    String head = run(List.of("git", "-C", root.toString(), "rev-parse", "HEAD"), root, 15).trim();
    Json.require(head.matches("[0-9a-f]{40}"), "Unexpected commit id");
    return Json.obj()
      .put("commit", head)
      .put("branch", branch(root))
      .put("files", plan.changeTotal)
      .put("message", "Collection committed locally. No push, remote or cloud sync was performed.");
  }

  synchronized ObjectNode history(String id) throws Exception {
    requireRoot(id);
    Json.require(inside(root), "Linked folder is no longer a Git repository");
    String out;
    try {
      out = run(
        List.of(
          "git",
          "-C",
          root.toString(),
          "log",
          "-n",
          "100",
          "--format=%H%x00%an%x00%ae%x00%aI%x00%s",
          "--",
          "workspace.json",
          "intend-directory.json",
          "requests"
        ),
        root,
        15
      );
    } catch (IllegalArgumentException empty) {
      return Json.obj().put("branch", branch(root)).set("commits", Json.arr());
    }
    ArrayNode commits = Json.arr();
    for (String line : out.split("\n")) {
      if (line.isBlank()) continue;
      String[] parts = line.split("\0", -1);
      if (parts.length == 5) commits.add(
        Json.obj()
          .put("commit", parts[0])
          .put("author", parts[1])
          .put("email", parts[2])
          .put("date", parts[3])
          .put("subject", parts[4].substring(0, Math.min(200, parts[4].length())))
      );
    }
    return Json.obj().put("branch", branch(root)).set("commits", commits);
  }

  synchronized ObjectNode compare(String id, String before, String after) throws Exception {
    requireRoot(id);
    Json.require(inside(root), "Linked folder is no longer a Git repository");
    Json.require(
      before.matches("[0-9a-f]{40}") && after.matches("[0-9a-f]{40}"),
      "Choose two full commit IDs from collection history"
    );
    Set<String> known = new HashSet<>();
    for (JsonNode c : history(id).path("commits")) known.add(Json.text(c, "commit"));
    Json.require(
      known.contains(before) && known.contains(after),
      "Choose commits from the current collection history"
    );
    TreeSet<String> paths = new TreeSet<>();
    for (String commit : List.of(before, after)) {
      JsonNode marker = Json.M.readTree(
        run(
          List.of("git", "-C", root.toString(), "show", commit + ":intend-directory.json"),
          root,
          15
        )
      );
      Json.require(
        DirectoryMirror.MARKER.equals(Json.text(marker, "format")) &&
          marker.path("files").isArray(),
        "This commit has no exact collection file list; comparison is unavailable"
      );
      for (JsonNode item : marker.path("files")) {
        String path = item.asText("");
        Json.require(
          validMirrorPath(path) &&
            (!path.startsWith("requests/") ||
              MIRROR_REQUEST.matcher(path.substring(path.lastIndexOf('/') + 1)).matches()),
          "Invalid collection file list in history"
        );
        paths.add(path);
      }
    }
    Json.require(paths.size() <= 2000, "Comparison exceeds 2000 mirror paths");
    // Read committed blobs only. No external diff drivers, textconv, working-tree reads, hooks or network.
    ArrayList<String> cmd = new ArrayList<>(
      List.of(
        "git",
        "-C",
        root.toString(),
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--no-renames",
        "--unified=3",
        before,
        after,
        "--"
      )
    );
    cmd.addAll(paths);
    String diff = run(cmd, root, 30);
    return Json.obj()
      .put("before", before)
      .put("after", after)
      .put("diff", diff)
      .put("paths", paths.size())
      .put(
        "notice",
        "Committed redacted mirror only. Ordinary names, paths and values may still be private. Working edits and unrelated repository files are excluded. Read-only local comparison; no merge, checkout or network."
      );
  }

  private String branchTicket;
  private String branchFingerprint;

  private String currentHead() throws Exception {
    return run(
      List.of("git", "-C", root.toString(), "rev-parse", "--verify", "HEAD"),
      root,
      15
    ).trim();
  }

  private TreeMap<String, String> branches() throws Exception {
    String refs = run(
      List.of(
        "git",
        "-C",
        root.toString(),
        "for-each-ref",
        "--format=%(refname:short) %(objectname)",
        "refs/heads/"
      ),
      root,
      15
    );
    TreeMap<String, String> result = new TreeMap<>();
    for (String line : refs.split("\n")) {
      if (line.isBlank()) continue;
      String[] pair = line.split(" ", 2);
      Json.require(
        pair.length == 2 && pair[1].matches("[0-9a-f]{40}"),
        "Invalid local branch entry"
      );
      Json.require(result.size() < 200, "Local branch list exceeds 200 entries");
      result.put(pair[0], pair[1]);
    }
    return result;
  }

  synchronized ObjectNode branchList(String id) throws Exception {
    requireRoot(id);
    Json.require(inside(root), "Linked folder is no longer a repository");
    ArrayNode list = Json.arr();
    for (var e : branches().entrySet())
      list.add(Json.obj().put("name", e.getKey()).put("head", e.getValue()));
    return Json.obj().put("current", branch(root)).set("branches", list);
  }

  private String branchState(String action, String target) throws Exception {
    Json.require(action.equals("create") || action.equals("switch"), "Choose create or switch");
    Json.require(
      target.matches("[A-Za-z0-9][A-Za-z0-9._/-]{0,99}") &&
        !target.contains("..") &&
        !target.contains("//") &&
        !target.endsWith("/") &&
        !target.endsWith(".") &&
        !target.endsWith(".lock"),
      "Choose a plain local branch name (1-100 characters)"
    );
    run(List.of("git", "check-ref-format", "--branch", target), root, 15);
    Json.require(
      run(
        List.of("git", "-C", root.toString(), "status", "--porcelain", "--untracked-files=all"),
        root,
        15
      ).isBlank(),
      "Branch operations require a clean repository, including staged work and untracked files. Commit or move them outside INTEND first."
    );
    Json.require(
      run(List.of("git", "-C", root.toString(), "ls-files", "--unmerged"), root, 15).isBlank(),
      "Resolve repository conflicts outside INTEND first"
    );
    for (String marker : List.of(
      "MERGE_HEAD",
      "CHERRY_PICK_HEAD",
      "REVERT_HEAD",
      "rebase-merge",
      "rebase-apply"
    )) {
      String path = run(
        List.of("git", "-C", root.toString(), "rev-parse", "--git-path", marker),
        root,
        15
      ).trim();
      Path p = Path.of(path);
      if (!p.isAbsolute()) p = root.resolve(p);
      Json.require(
        !Files.exists(p),
        "Finish the repository's merge/rebase/cherry-pick operation outside INTEND first"
      );
    }
    refuseFilters();
    TreeMap<String, String> refs = branches();
    String head = currentHead();
    Json.require(
      action.equals("create") ? !refs.containsKey(target) : refs.containsKey(target),
      action.equals("create") ? "Branch already exists" : "Choose an existing local branch"
    );
    Json.require(
      !action.equals("switch") || !branch(root).equals(target),
      "Already on this branch"
    );
    return action + "\n" + target + "\n" + branch(root) + "\n" + head + "\n" + refs;
  }

  synchronized ObjectNode branchReview(String id, String action, String target) throws Exception {
    requireRoot(id);
    branchFingerprint = branchState(action, target);
    branchTicket = UUID.randomUUID().toString();
    return Json.obj()
      .put("ticket", branchTicket)
      .put("action", action)
      .put("target", target)
      .put("current", branch(root))
      .put(
        "notice",
        action.equals("create")
          ? "Create a local branch at the current commit without switching. No remote or network. Active INTEND workspace and credentials stay unchanged."
          : "Switch repository files to this local branch. Active INTEND workspace and credentials stay unchanged. To load the branch collection, use the existing reviewed workspace import. No force, merge, remote or network; ignored-file overwrites are refused."
      );
  }

  synchronized ObjectNode branchApply(
    String id,
    String action,
    String target,
    String ticket
  ) throws Exception {
    requireRoot(id);
    Json.require(
      branchTicket != null && branchTicket.equals(ticket),
      "Review this branch operation first"
    );
    String expected = branchFingerprint;
    branchTicket = null;
    branchFingerprint = null;
    Json.require(
      expected.equals(branchState(action, target)),
      "Repository changed after branch review. Review again."
    );
    if (action.equals("create")) run(
      List.of("git", "-C", root.toString(), "branch", "--", target),
      root,
      30
    );
    else run(
      List.of("git", "-C", root.toString(), "switch", "--no-overwrite-ignore", "--", target),
      root,
      30
    );
    reviewedPlan = null;
    return branchList(id);
  }

  synchronized ObjectNode environmentBinding(
    String id,
    Store store,
    JsonNode workspace,
    String action,
    String expectedBranch,
    String expectedHead,
    String environmentId
  ) throws Exception {
    requireRoot(id);
    Json.validateWorkspace(workspace);
    Json.require(inside(root), "Linked folder is no longer a repository");
    String current = branch(root),
      head = currentHead();
    Json.require(
      branches().containsKey(current),
      "Detached HEAD has no branch environment binding"
    );
    Path file = store.root.resolve("git-branch-environments.json");
    ObjectNode records = Json.obj();
    if (Files.exists(file)) {
      Json.require(
        !Files.isSymbolicLink(file) && Files.isRegularFile(file) && Files.size(file) <= 262144,
        "Invalid branch environment registry"
      );
      JsonNode read = Json.M.readTree(Files.readAllBytes(file));
      Json.require(read.isObject() && read.size() <= 1000, "Invalid branch environment registry");
      for (var it = read.fields(); it.hasNext(); ) {
        var item = it.next();
        Json.require(
          item.getKey().length() <= 400 &&
            item.getValue().isTextual() &&
            item.getValue().asText().length() <= 200,
          "Invalid branch environment record"
        );
      }
      records = (ObjectNode) read;
    }
    String key =
      java.util.HexFormat.of().formatHex(
        java.security.MessageDigest.getInstance("SHA-256").digest(
          root.toString().getBytes(StandardCharsets.UTF_8)
        )
      ) +
      ":" +
      current;
    if (!action.equals("read")) {
      Json.require(
        action.equals("bind") || action.equals("resolve"),
        "Choose read, bind or resolve"
      );
      Json.require(
        current.equals(expectedBranch) && head.equals(expectedHead),
        "Repository branch changed after review. Refresh binding first."
      );
    }
    if (action.equals("bind")) {
      boolean found = environmentId.isEmpty();
      for (JsonNode env : workspace.path("environments"))
        if (Json.text(env, "id").equals(environmentId)) found = true;
      Json.require(found, "Choose an environment in the active workspace");
      if (environmentId.isEmpty()) records.remove(key);
      else {
        Json.require(
          records.has(key) || records.size() < 1000,
          "Branch environment registry limit1000"
        );
        records.put(key, environmentId);
      }
      Files.createDirectories(store.root);
      Store.atomicMeta(file, records);
    }
    String selected = records.path(key).asText("");
    boolean available = false;
    for (JsonNode env : workspace.path("environments"))
      if (Json.text(env, "id").equals(selected)) available = true;
    if (action.equals("resolve")) Json.require(
      available,
      "Bound environment is missing from the active workspace. Bind another environment."
    );
    return Json.obj()
      .put("branch", current)
      .put("head", head)
      .put("environmentId", selected)
      .put("available", available)
      .put(
        "notice",
        "Local project binding stores environment ID only, outside Git. No values/credentials copied, no request sent. Selection requires explicit Apply. Request-specific bindings still override workspace selection."
      );
  }

  private String conflictTicket, conflictFingerprint, conflictPath, conflictContent;

  private TreeSet<String> conflicts() throws Exception {
    String text = run(
      List.of("git", "-C", root.toString(), "ls-files", "--unmerged", "-z"),
      root,
      15
    );
    TreeSet<String> result = new TreeSet<>();
    for (String entry : text.split("\0")) {
      if (entry.isBlank()) continue;
      int tab = entry.indexOf('\t');
      Json.require(tab > 0, "Invalid conflict index");
      String mode = entry.substring(0, 6),
        path = entry.substring(tab + 1);
      Json.require(
        mode.equals("100644") || mode.equals("100755"),
        "Non-regular conflict entries require external resolution"
      );
      result.add(path);
      Json.require(result.size() <= 100, "Conflict list exceeds100 files");
    }
    return result;
  }

  private String conflictState(String path) throws Exception {
    Json.require(conflicts().contains(path), "File is no longer conflicted");
    Json.require(
      validMirrorPath(path) &&
        !path.matches(".*[\\p{Cntrl}].*") &&
        (path.equals("workspace.json") ||
          (path.startsWith("requests/") &&
            MIRROR_REQUEST.matcher(path.substring(path.lastIndexOf('/') + 1)).matches())),
      "Resolve only workspace.json or exact owned request JSON; other conflicts require external resolution"
    );
    Json.require(
      ownedPaths(headTracked()).contains(path),
      "Conflict path is not owned by the current INTEND mirror"
    );
    refuseFilters();
    Path disk = root.resolve(path);
    Json.require(
      safeTarget(disk) &&
        Files.isRegularFile(disk, LinkOption.NOFOLLOW_LINKS) &&
        Files.size(disk) <= 262144,
      "Conflict work file must be plain and at most256KB"
    );
    String operation = run(
      List.of("git", "-C", root.toString(), "rev-parse", "--git-path", "MERGE_HEAD"),
      root,
      15
    ).trim();
    Path merge = Path.of(operation);
    if (!merge.isAbsolute()) merge = root.resolve(merge);
    String mergeState = Files.exists(merge) ? Files.readString(merge) : "";
    return (
      mergeState +
      "\n" +
      currentHead() +
      "\n" +
      branch(root) +
      "\n" +
      run(List.of("git", "-C", root.toString(), "ls-files", "--stage", "-z"), root, 15) +
      "\n" +
      java.util.HexFormat.of().formatHex(
        java.security.MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(disk))
      )
    );
  }

  synchronized ObjectNode conflictRead(String id, String path) throws Exception {
    requireRoot(id);
    ArrayNode list = Json.arr();
    for (String p : conflicts()) list.add(p);
    ObjectNode result = Json.obj().set("paths", list);
    if (path.isEmpty()) return result.put(
      "notice",
      "Choose an owned JSON conflict. Unsupported paths need external resolution."
    );
    result.put("sourceState", conflictState(path));
    result.put("path", path);
    ArrayNode stages = Json.arr();
    String unmerged = run(
      List.of(
        "git",
        "-C",
        root.toString(),
        "ls-files",
        "--unmerged",
        "-z",
        "--",
        ":(literal)" + path
      ),
      root,
      15
    );
    for (String entry : unmerged.split("\0")) {
      if (entry.isBlank()) continue;
      String[] meta = entry.substring(0, entry.indexOf('\t')).split(" ");
      String stage = meta[2];
      String content = run(
        List.of("git", "-C", root.toString(), "show", ":" + stage + ":" + path),
        root,
        15
      );
      stages.add(Json.obj().put("stage", stage).put("content", content));
    }
    result.set("stages", stages);
    result.put("working", Files.readString(root.resolve(path)));
    return result;
  }

  synchronized ObjectNode conflictReview(String id, String path, String content) throws Exception {
    return conflictReview(id, path, content, "");
  }

  synchronized ObjectNode conflictReview(
    String id,
    String path,
    String content,
    String sourceState
  ) throws Exception {
    requireRoot(id);
    conflictTicket = null;
    Json.require(
      content.getBytes(StandardCharsets.UTF_8).length <= 262144,
      "Resolution exceeds256KB"
    );
    String state = conflictState(path);
    Json.require(
      sourceState.isEmpty() || sourceState.equals(state),
      "Conflict source changed since read; inspect again before reviewing a draft"
    );
    JsonNode parsed = SchemaCheck.parse(content);
    if (path.equals("workspace.json")) Json.validateWorkspace(parsed);
    else Json.validateRequest(parsed);
    conflictTicket = UUID.randomUUID().toString();
    conflictFingerprint = state;
    conflictPath = path;
    conflictContent = content;
    return Json.obj()
      .put("ticket", conflictTicket)
      .put("path", path)
      .put("bytes", content.getBytes(StandardCharsets.UTF_8).length)
      .put(
        "notice",
        "Replace this exact local file with reviewed JSON and stage only this path. No commit, merge continuation, reset, network or active workspace change. Other conflicts and mirror consistency need separate review. Local content can contain private values."
      );
  }

  synchronized ObjectNode conflictApply(String id, String ticket) throws Exception {
    requireRoot(id);
    Json.require(
      conflictTicket != null && conflictTicket.equals(ticket),
      "Review conflict resolution first"
    );
    String expected = conflictFingerprint,
      path = conflictPath,
      content = conflictContent;
    conflictTicket = null;
    conflictContent = null;
    Json.require(
      expected.equals(conflictState(path)),
      "Conflict index or work file changed after review. Review again."
    );
    Path dest = root.resolve(path),
      stage = Files.createTempFile(dest.getParent(), ".intend-resolution-", ".pending");
    try {
      Store.privateFile(stage);
      Files.writeString(stage, content);
      Store.force(stage);
      Store.replace(stage, dest);
    } finally {
      Files.deleteIfExists(stage);
    }
    try {
      run(List.of("git", "-C", root.toString(), "add", "--", ":(literal)" + path), root, 30);
    } catch (Exception error) {
      throw new IllegalArgumentException(
        "Reviewed file written, but staging failed. Inspect repository before retrying: " +
          error.getMessage()
      );
    }
    Json.require(
      !conflicts().contains(path),
      "File written but conflict remains. Inspect repository before retrying."
    );
    return Json.obj().put("path", path).put("staged", true).put("remaining", conflicts().size());
  }

  private long environmentExpires;
  private String environmentTicket, environmentState, environmentCurrent;
  private ObjectNode environmentDraft;

  synchronized ObjectNode environmentSnapshotReview(
    String id,
    JsonNode workspace,
    String environmentId
  ) throws Exception {
    requireRoot(id);
    environmentTicket = null;
    Json.validateWorkspace(workspace);
    String head = currentHead(),
      branch = branch(root);
    Json.require(
      workspace.toString().getBytes(StandardCharsets.UTF_8).length <= 20 * 1024 * 1024,
      "Workspace snapshot bound20MB"
    );
    Json.require(branches().containsKey(branch), "Detached HEAD has no branch snapshot");
    JsonNode committed = SchemaCheck.parse(
      run(List.of("git", "-C", root.toString(), "show", head + ":workspace.json"), root, 15)
    );
    Json.validateWorkspace(committed);
    Json.require(
      committed.equals(DirectoryMirror.portable(committed)),
      "Committed workspace contains nonportable data; cannot import as redacted environment snapshot"
    );
    String chosen = environmentId.isEmpty()
      ? Json.text(committed, "selectedEnvironment")
      : environmentId;
    JsonNode snapshot = null,
      current = null;
    for (JsonNode e : committed.path("environments"))
      if (Json.text(e, "id").equals(chosen)) snapshot = e;
    for (JsonNode e : workspace.path("environments"))
      if (Json.text(e, "id").equals(chosen)) current = e;
    Json.require(
      snapshot != null && current != null,
      "Choose an environment ID present in both committed and active workspace; new identity import needs normal workspace import"
    );
    ObjectNode draft = (ObjectNode) snapshot.deepCopy();
    ArrayNode preserved = Json.arr();
    Map<String, JsonNode> currentRows = new HashMap<>();
    for (JsonNode row : current.path("values")) {
      String key = Json.text(row, "key");
      Json.require(!currentRows.containsKey(key), "Active environment has duplicate keys");
      currentRows.put(key, row);
    }
    Set<String> keys = new HashSet<>();
    for (JsonNode row : draft.path("values")) {
      String key = Json.text(row, "key");
      Json.require(keys.add(key), "Snapshot has duplicate keys");
      JsonNode old = currentRows.get(key);
      boolean secret = row.path("secret").asBoolean() || Json.sensitive(key);
      if (old != null) {
        boolean oldSecret = old.path("secret").asBoolean() || Json.sensitive(key);
        Json.require(
          secret == oldSecret,
          "Secret classification differs; adjust explicitly outside snapshot load"
        );
        if (secret) {
          ((ObjectNode) row).put("value", Json.text(old, "value")).put("secret", true);
          preserved.add(key);
        }
      }
    }
    for (var e : currentRows.entrySet())
      if (
        (e.getValue().path("secret").asBoolean() || Json.sensitive(e.getKey())) &&
        !keys.contains(e.getKey())
      ) {
        ((ArrayNode) draft.path("values")).add(e.getValue().deepCopy());
        preserved.add(e.getKey());
      }
    environmentDraft = draft;
    environmentState = head + "\n" + branch;
    environmentCurrent = workspace.toString();
    environmentTicket = UUID.randomUUID().toString();
    environmentExpires = System.currentTimeMillis() + 120000;
    ObjectNode visible = (ObjectNode) Json.clean(
      Json.obj().set("environments", Json.arr().add(draft))
    )
      .path("environments")
      .get(0);
    ObjectNode review = Json.obj()
      .put("ticket", environmentTicket)
      .put("branch", branch)
      .put("head", head)
      .put("environmentId", chosen)
      .put("expiresAt", environmentExpires);
    review.set("environment", visible);
    review.set(
      "current",
      Json.clean(Json.obj().set("environments", Json.arr().add(current)))
        .path("environments")
        .get(0)
    );
    review.set("preservedSecretKeys", preserved);
    return review;
  }

  synchronized ObjectNode environmentSnapshotApply(
    String id,
    JsonNode workspace,
    String ticket
  ) throws Exception {
    requireRoot(id);
    Json.require(
      environmentTicket != null && environmentTicket.equals(ticket),
      "Review branch snapshot first"
    );
    environmentTicket = null;
    Json.require(System.currentTimeMillis() < environmentExpires, "Branch snapshot review expired");
    Json.require(
      environmentState.equals(currentHead() + "\n" + branch(root)) &&
        environmentCurrent.equals(workspace.toString()),
      "Branch or active workspace changed; review again"
    );
    ObjectNode result = Json.obj().put("environmentId", Json.text(environmentDraft, "id"));
    result.set("environment", environmentDraft.deepCopy());
    environmentDraft = null;
    environmentCurrent = null;
    return result;
  }

  private GitMerge merge;

  synchronized ObjectNode mergeStatus(String id) throws Exception {
    requireRoot(id);
    if (merge == null) merge = new GitMerge(root);
    return merge.status();
  }

  synchronized ObjectNode mergeReview(
    String id,
    String action,
    String target,
    String author,
    String email,
    String message
  ) throws Exception {
    requireRoot(id);
    if (merge == null) merge = new GitMerge(root);
    return merge.review(action, target, author, email, message);
  }

  synchronized ObjectNode mergeApply(String id, String ticket) throws Exception {
    requireRoot(id);
    Json.require(merge != null, "Review merge first");
    return merge.apply(ticket);
  }

  synchronized void close() {
    environmentTicket = null;
    environmentDraft = null;
    environmentCurrent = null;
    merge = null;
    conflictTicket = null;
    conflictContent = null;
    root = null;
    rootKey = null;
    reviewedPlan = null;
    branchTicket = null;
    branchFingerprint = null;
  }
}

/** Small SHA-256 helper kept separate so GitWorkspace stays readable. */
final class HexFormatHolder {

  static String sha(String id) throws Exception {
    return HexFormat.of()
      .formatHex(
        java.security.MessageDigest.getInstance("SHA-256").digest(
          id.getBytes(StandardCharsets.UTF_8)
        )
      )
      .substring(0, 16);
  }
}
