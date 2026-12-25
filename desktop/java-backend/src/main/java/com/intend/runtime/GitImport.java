package com.intend.runtime;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

/** Explicit read-only Git repository import: shallow public clone into managed storage, then the same capability-based read-only source view. Isolated from user git configuration and environment: no credential helpers, prompts, hooks, filters, templates or external protocol helpers. No credentials, SSH or local paths; no writes outside the managed import directory. */
final class GitImport {

  static final long MAX_BYTES = 50L * 1024 * 1024,
    MIN_FREE = 100L * 1024 * 1024;
  static final int RETAINED = 4;

  static ObjectNode clone(Path dataRoot, SourceView source, String url) throws Exception {
    return clone(dataRoot, source, url, Map.of());
  }

  static ObjectNode clone(
    Path dataRoot,
    SourceView source,
    String url,
    Map<String, String> extraEnv
  ) throws Exception {
    return clone(dataRoot, source, url, extraEnv, MAX_BYTES);
  }

  static ObjectNode clone(
    Path dataRoot,
    SourceView source,
    String url,
    Map<String, String> extraEnv,
    long watchLimit
  ) throws Exception {
    Json.require(url.length() <= 2048 && !url.isBlank(), "Choose a repository URL");
    URI uri;
    try {
      uri = new URI(url);
    } catch (java.net.URISyntaxException bad) {
      throw new IllegalArgumentException("Invalid repository URL");
    }
    String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
    Json.require(
      scheme.equals("https") || scheme.equals("http"),
      "Only http(s) repository URLs are imported. SSH, local paths and other schemes are refused"
    );
    Json.require(
      uri.getUserInfo() == null,
      "Credentials in repository URLs are refused. Import public repositories only"
    );
    String host = uri.getHost();
    Json.require(
      host != null && host.length() <= 253 && !host.isBlank(),
      "Invalid repository host"
    );
    Path base = dataRoot.resolve("git-imports");
    Files.createDirectories(base);
    Json.require(
      Files.getFileStore(base).getUsableSpace() >= MIN_FREE,
      "Not enough local storage for a repository import"
    );
    prune(base);
    Path target = Files.createTempDirectory(base, "clone-"),
      empty = base.resolve("empty-template");
    Files.createDirectories(empty);
    boolean kept = false;
    try {
      List<String> command = new ArrayList<>(
        List.of(
          "git",
          "clone",
          "--depth",
          "1",
          "--single-branch",
          "--no-tags",
          "--template",
          empty.toString(),
          "-c",
          "lfs.skipSmudge=true",
          "-c",
          "credential.helper=",
          "-c",
          "core.symlinks=false",
          "-c",
          "core.hooksPath=" + empty,
          "--",
          url,
          target.toString()
        )
      );
      cloneBounded(
        command,
        childEnv(System.getenv(), extraEnv),
        target,
        120,
        watchLimit,
        "Git clone failed or timed out. Check the URL is a public repository"
      );
      long[] size = { 0 };
      int[] entries = { 0 };
      try (var walk = Files.walk(target)) {
        for (Path p : (Iterable<Path>) walk::iterator) {
          Json.require(++entries[0] <= 20000, "Repository exceeds20000 entry import bound");
          if (Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)) {
            size[0] += Files.size(p);
            Json.require(size[0] <= MAX_BYTES, "Repository exceeds50MB import bound");
          }
        }
      }
      String commit = run(
        new String[] { "git", "-C", target.toString(), "rev-parse", "HEAD" },
        childEnv(System.getenv(), extraEnv),
        15,
        "Imported repository revision could not be read"
      ).trim();
      Json.require(commit.matches("[0-9a-f]{40}"), "Imported repository revision unexpected");
      ObjectNode opened = source.open(target.toString());
      opened
        .put("importedFrom", uri.getAuthority() + (uri.getPath() == null ? "" : uri.getPath()))
        .put("commit", commit)
        .put("managedImport", true);
      kept = true;
      return opened;
    } finally {
      if (!kept) delete(target);
    }
  }

  /** Child git processes see no inherited GIT_* variables and no user/system config: global and system config are /dev/null, terminal prompts and askpass are off, only http/https transport is permitted. */
  static Map<String, String> childEnv(Map<String, String> parent, Map<String, String> extra) {
    Map<String, String> env = new TreeMap<>(parent);
    env
      .keySet()
      .removeIf(
        k -> k.startsWith("GIT_") || k.equals("SSH_ASKPASS") || k.equals("XDG_CONFIG_HOME")
      );
    env.put("GIT_CONFIG_NOSYSTEM", "1");
    env.put("GIT_CONFIG_GLOBAL", "/dev/null");
    env.put("GIT_TERMINAL_PROMPT", "0");
    env.put("GIT_ALLOW_PROTOCOL", "https:http");
    env.putAll(extra);
    return env;
  }

  private static void cloneBounded(
    List<String> command,
    Map<String, String> env,
    Path target,
    int seconds,
    long watchLimit,
    String failure
  ) throws Exception {
    ProcessBuilder pb = new ProcessBuilder(command).redirectErrorStream(true);
    pb.environment().clear();
    pb.environment().putAll(env);
    Process p = pb.start();
    var reading = CompletableFuture.supplyAsync(() -> {
      try {
        return p.getInputStream().readNBytes(65537);
      } catch (java.io.IOException error) {
        throw new CompletionException(error);
      }
    });
    boolean oversized = false;
    try {
      long deadline = System.nanoTime() + seconds * 1_000_000_000L;
      while (p.isAlive()) {
        if (System.nanoTime() > deadline) break;
        try {
          p.waitFor(300, TimeUnit.MILLISECONDS);
        } catch (InterruptedException interrupted) {
          Thread.currentThread().interrupt();
          break;
        }
        if (sizeOf(target) > watchLimit) {
          oversized = true;
          break;
        }
      }
      Json.require(
        !oversized,
        "Repository import exceeded the monitored " +
          watchLimit / 1048576 +
          "MB transfer cutoff. The partial clone was stopped and removed. The cutoff is polled every300ms, so transfer can briefly overshoot before the kill."
      );
      Json.require(!p.isAlive(), failure);
      String output = new String(reading.get(2, TimeUnit.SECONDS), StandardCharsets.UTF_8);
      Json.require(p.exitValue() == 0, failure + gitDetail(output));
    } finally {
      killTree(p);
    }
  }

  static void killTree(Process p) {
    // Keep handles before terminating parents: a second descendants() query can lose reparented children.
    List<ProcessHandle> children = p.descendants().toList();
    for (ProcessHandle child : children) if (child.isAlive()) child.destroy();
    for (ProcessHandle child : children) if (child.isAlive()) child.destroyForcibly();
    if (p.isAlive()) p.destroyForcibly();
    long deadline = System.nanoTime() + 3_000_000_000L;
    while (
      System.nanoTime() < deadline &&
      (p.isAlive() || children.stream().anyMatch(ProcessHandle::isAlive))
    ) {
      try {
        Thread.sleep(20);
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        break;
      }
    }
    if (
      p.isAlive() || children.stream().anyMatch(ProcessHandle::isAlive)
    ) throw new IllegalArgumentException(
      "Repository import processes did not stop. Partial cleanup could not be confirmed."
    );
  }

  static String gitDetail(String output) {
    String[] lines = output.split("\\n");
    String last = "";
    for (String line : lines) if (!line.isBlank()) last = line.trim();
    if (last.length() > 200) last = last.substring(0, 200);
    return last.isEmpty() ? "" : ": git: " + last;
  }

  private static long sizeOf(Path dir) {
    if (!Files.exists(dir)) return 0;
    long[] size = { 0 };
    try (var walk = Files.walk(dir)) {
      for (Path p : (Iterable<Path>) walk::iterator) {
        if (Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)) {
          try {
            size[0] += Files.size(p);
          } catch (IOException ignored) {}
          if (size[0] > MAX_BYTES) return size[0];
        }
      }
    } catch (Exception ignored) {}
    return size[0];
  }

  private static String run(
    String[] command,
    Map<String, String> env,
    int seconds,
    String failure
  ) throws Exception {
    ProcessBuilder pb = new ProcessBuilder(command).redirectErrorStream(true);
    pb.environment().clear();
    pb.environment().putAll(env);
    Process p = pb.start();
    var reading = CompletableFuture.supplyAsync(() -> {
      try {
        return p.getInputStream().readNBytes(65537);
      } catch (java.io.IOException error) {
        throw new CompletionException(error);
      }
    });
    try {
      Json.require(p.waitFor(seconds, TimeUnit.SECONDS), failure);
      String output = new String(reading.get(2, TimeUnit.SECONDS), StandardCharsets.UTF_8);
      Json.require(p.exitValue() == 0, failure);
      return output.length() <= 65536 ? output : output.substring(0, 65536);
    } finally {
      killTree(p);
    }
  }

  private static void prune(Path base) throws Exception {
    List<Path> clones = new ArrayList<>();
    try (var listed = Files.list(base)) {
      listed
        .filter(
          p ->
            Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS) &&
            p.getFileName().toString().startsWith("clone-")
        )
        .forEach(clones::add);
    }
    clones.sort(Comparator.comparing(Path::toString));
    while (clones.size() >= RETAINED) {
      delete(clones.remove(0));
    }
  }

  static void delete(Path dir) {
    if (dir == null) return;
    Exception last = null;
    for (int attempt = 0; attempt < 20; attempt++) {
      if (!Files.exists(dir, LinkOption.NOFOLLOW_LINKS)) return;
      try (var walk = Files.walk(dir)) {
        for (Path path : walk.sorted(Comparator.reverseOrder()).toList()) {
          try {
            Files.deleteIfExists(path);
          } catch (AccessDeniedException denied) {
            // Git pack files in this managed clone can be read-only on Windows.
            if (java.io.File.separatorChar != '\\' ||
                !Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS) ||
                !Boolean.TRUE.equals(Files.getAttribute(path, "dos:readonly", LinkOption.NOFOLLOW_LINKS)))
              throw denied;
            Files.setAttribute(path, "dos:readonly", false, LinkOption.NOFOLLOW_LINKS);
            Files.deleteIfExists(path);
          }
        }
      } catch (Exception error) {
        last = error;
      }
      if (!Files.exists(dir, LinkOption.NOFOLLOW_LINKS)) return;
      try {
        Thread.sleep(50);
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        break;
      }
    }
    throw new IllegalArgumentException(
      "Partial repository cleanup could not be confirmed; directory remains: " + dir.getFileName(),
      last
    );
  }
}
