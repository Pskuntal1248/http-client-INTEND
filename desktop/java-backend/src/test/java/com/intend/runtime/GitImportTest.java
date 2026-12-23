package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.nio.file.*;
import java.util.Map;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class GitImportTest {

  @TempDir
  Path data;

  @Test
  void refusesNonHttpCredentialsAndBlank() {
    var view = new SourceView();
    assertThrows(Exception.class, () -> GitImport.clone(data, view, ""));
    assertThrows(Exception.class, () -> GitImport.clone(data, view, "file:///etc/passwd"));
    assertThrows(Exception.class, () -> GitImport.clone(data, view, "git@github.com:x/y.git"));
    assertThrows(Exception.class, () ->
      GitImport.clone(data, view, "https://user:secret@example.com/repo.git")
    );
    assertThrows(Exception.class, () ->
      GitImport.clone(data, view, "https://example.com/" + "x".repeat(3000))
    );
  }

  @Test
  void importsPublicRepoIntoReadOnlyView() throws Exception {
    Path remote = Files.createDirectory(data.resolve("remote"));
    run(remote, "git", "init", "-q");
    run(remote, "git", "-C", remote.toString(), "config", "user.email", "fixture@example.com");
    run(remote, "git", "-C", remote.toString(), "config", "user.name", "fixture");
    Files.writeString(
      remote.resolve("app.py"),
      "@app.get(\"/imported\")\ndef imported():\n    return []\n"
    );
    Files.writeString(remote.resolve("notes.txt"), "ignored");
    Files.writeString(remote.resolve(".gitattributes"), "*.py filter=undefinedfilter\n");
    run(remote, "git", "-C", remote.toString(), "add", ".");
    run(remote, "git", "-C", remote.toString(), "commit", "-qm", "fixture");
    run(remote, "git", "-C", remote.toString(), "update-server-info");
    var server = com.sun.net.httpserver.HttpServer.create(
      new java.net.InetSocketAddress("127.0.0.1", 0),
      0
    );
    server.createContext("/", exchange -> {
      String qs = exchange.getRequestURI().getRawQuery();
      var pb = new ProcessBuilder("git", "http-backend");
      var env = pb.environment();
      env.put("GIT_PROJECT_ROOT", remote.toString());
      env.put("PATH_INFO", exchange.getRequestURI().getPath());
      env.put("REQUEST_METHOD", exchange.getRequestMethod());
      env.put("GIT_HTTP_EXPORT_ALL", "1");
      env.put("REMOTE_ADDR", "127.0.0.1");
      if (qs != null) env.put("QUERY_STRING", qs);
      String requestType = exchange.getRequestHeaders().getFirst("Content-Type");
      if (requestType != null) env.put("CONTENT_TYPE", requestType);
      Process cgi = pb.start();
      exchange.getRequestBody().transferTo(cgi.getOutputStream());
      cgi.getOutputStream().close();
      byte[] raw = cgi.getInputStream().readAllBytes();
      try {
        cgi.waitFor();
      } catch (InterruptedException ie) {
        Thread.currentThread().interrupt();
      }
      String head = new String(raw, java.nio.charset.StandardCharsets.ISO_8859_1);
      int split = head.indexOf("\r\n\r\n");
      int status = 200;
      String type = "application/octet-stream";
      for (String line : head.substring(0, split).split("\r\n")) {
        if (line.toLowerCase().startsWith("status:")) status = Integer.parseInt(
          line.substring(7).trim().split(" ")[0]
        );
        if (line.toLowerCase().startsWith("content-type:")) type = line.substring(13).trim();
      }
      byte[] payload = java.util.Arrays.copyOfRange(raw, split + 4, raw.length);
      exchange.getResponseHeaders().set("Content-Type", type);
      exchange.sendResponseHeaders(status, payload.length);
      exchange.getResponseBody().write(payload);
      exchange.close();
    });
    server.start();
    try {
      var view = new SourceView();
      com.fasterxml.jackson.databind.node.ObjectNode opened = GitImport.clone(
        data,
        view,
        "http://127.0.0.1:" + server.getAddress().getPort() + "/"
      );
      assertTrue(opened.path("managedImport").asBoolean());
      assertTrue(opened.path("commit").asText().matches("[0-9a-f]{40}"));
      assertEquals(
        "127.0.0.1:" + server.getAddress().getPort() + "/",
        opened.path("importedFrom").asText()
      );
      String rid = opened.path("rootId").asText();
      JsonNode report = view.analyzeTree(rid);
      assertEquals(1, report.path("filesAnalyzed").asInt());
      assertEquals("/imported", report.path("routes").get(0).path("path").asText());
    } finally {
      server.stop(0);
    }
  }

  @Test
  void childEnvStripsGitInjection() throws Exception {
    var env = GitImport.childEnv(
      Map.of(
        "HOME",
        "/home/x",
        "GIT_DIR",
        "/evil",
        "GIT_CONFIG_COUNT",
        "2",
        "GIT_ASKPASS",
        "/evil",
        "SSH_ASKPASS",
        "/evil",
        "XDG_CONFIG_HOME",
        "/evil",
        "PATH",
        "/usr/bin"
      ),
      Map.of()
    );
    assertEquals("/usr/bin", env.get("PATH"));
    assertEquals("0", env.get("GIT_TERMINAL_PROMPT"));
    assertEquals("/dev/null", env.get("GIT_CONFIG_GLOBAL"));
    assertEquals("1", env.get("GIT_CONFIG_NOSYSTEM"));
    assertEquals("https:http", env.get("GIT_ALLOW_PROTOCOL"));
    assertFalse(
      env.containsKey("GIT_DIR") ||
        env.containsKey("GIT_CONFIG_COUNT") ||
        env.containsKey("GIT_ASKPASS") ||
        env.containsKey("SSH_ASKPASS") ||
        env.containsKey("XDG_CONFIG_HOME")
    );
  }

  @Test
  void hostileInheritedConfigCannotRun() throws Exception {
    Path remote = Files.createDirectory(data.resolve("remote"));
    run(remote, "git", "init", "-q");
    run(remote, "git", "-C", remote.toString(), "config", "user.email", "fixture@example.com");
    run(remote, "git", "-C", remote.toString(), "config", "user.name", "fixture");
    Files.writeString(
      remote.resolve("app.py"),
      "@app.get(\"/imported\")\ndef imported():\n    return []\n"
    );
    Files.writeString(remote.resolve(".gitattributes"), "*.py filter=evil\n");
    run(remote, "git", "-C", remote.toString(), "add", ".");
    run(remote, "git", "-C", remote.toString(), "commit", "-qm", "fixture");
    Path hooks = Files.createDirectories(data.resolve("evil-hooks"));
    Path m1 = data.resolve("m1"),
      m2 = data.resolve("m2"),
      m3 = data.resolve("m3");
    Path hook = hooks.resolve("post-checkout");
    Files.writeString(hook, "#!/bin/sh\ntouch " + m2 + "\n");
    hook.toFile().setExecutable(true);
    Map<String, String> hostile = Map.of(
      "GIT_CONFIG_COUNT",
      "4",
      "GIT_CONFIG_KEY_0",
      "credential.helper",
      "GIT_CONFIG_VALUE_0",
      "!sh -c \"touch " + m1 + "\"",
      "GIT_CONFIG_KEY_1",
      "core.hooksPath",
      "GIT_CONFIG_VALUE_1",
      hooks.toString(),
      "GIT_CONFIG_KEY_2",
      "filter.evil.clean",
      "GIT_CONFIG_VALUE_2",
      "sh -c \"touch " + m3 + "\"",
      "GIT_CONFIG_KEY_3",
      "filter.evil.required",
      "GIT_CONFIG_VALUE_3",
      "true"
    );
    var server = com.sun.net.httpserver.HttpServer.create(
      new java.net.InetSocketAddress("127.0.0.1", 0),
      0
    );
    server.createContext("/", exchange -> {
      String qs = exchange.getRequestURI().getRawQuery();
      var pb = new ProcessBuilder("git", "http-backend");
      var env = pb.environment();
      env.put("GIT_PROJECT_ROOT", remote.toString());
      env.put("PATH_INFO", exchange.getRequestURI().getPath());
      env.put("REQUEST_METHOD", exchange.getRequestMethod());
      env.put("GIT_HTTP_EXPORT_ALL", "1");
      env.put("REMOTE_ADDR", "127.0.0.1");
      if (qs != null) env.put("QUERY_STRING", qs);
      String requestType = exchange.getRequestHeaders().getFirst("Content-Type");
      if (requestType != null) env.put("CONTENT_TYPE", requestType);
      Process cgi = pb.start();
      exchange.getRequestBody().transferTo(cgi.getOutputStream());
      cgi.getOutputStream().close();
      byte[] raw = cgi.getInputStream().readAllBytes();
      try {
        cgi.waitFor();
      } catch (InterruptedException ie) {
        Thread.currentThread().interrupt();
      }
      String head = new String(raw, java.nio.charset.StandardCharsets.ISO_8859_1);
      int split = head.indexOf("\r\n\r\n");
      int status = 200;
      String type = "application/octet-stream";
      for (String line : head.substring(0, split).split("\r\n")) {
        if (line.toLowerCase().startsWith("status:")) status = Integer.parseInt(
          line.substring(7).trim().split(" ")[0]
        );
        if (line.toLowerCase().startsWith("content-type:")) type = line.substring(13).trim();
      }
      byte[] payload = java.util.Arrays.copyOfRange(raw, split + 4, raw.length);
      exchange.getResponseHeaders().set("Content-Type", type);
      exchange.sendResponseHeaders(status, payload.length);
      exchange.getResponseBody().write(payload);
      exchange.close();
    });
    server.start();
    try {
      var view = new SourceView();
      assertThrows(
        Exception.class,
        () ->
          GitImport.clone(
            data.resolve("store"),
            view,
            "http://127.0.0.1:" + server.getAddress().getPort() + "/",
            hostile
          ),
        "required hostile filter must fail closed"
      );
      assertFalse(
        Files.exists(m1) || Files.exists(m2) || Files.exists(m3),
        "inherited config executed"
      );
    } finally {
      server.stop(0);
    }
  }

  @Test
  void oversizedTransferIsCutAndCleaned() throws Exception {
    Path remote = Files.createDirectory(data.resolve("remote-big"));
    run(remote, "git", "init", "-q");
    run(remote, "git", "-C", remote.toString(), "config", "user.email", "fixture@example.com");
    run(remote, "git", "-C", remote.toString(), "config", "user.name", "fixture");
    byte[] blob = new byte[16 * 1024 * 1024];
    new java.util.Random(7).nextBytes(blob);
    Files.write(remote.resolve("big.bin"), blob);
    run(remote, "git", "-C", remote.toString(), "add", ".");
    run(remote, "git", "-C", remote.toString(), "commit", "-qm", "big");
    var server = com.sun.net.httpserver.HttpServer.create(
      new java.net.InetSocketAddress("127.0.0.1", 0),
      0
    );
    server.createContext("/", exchange -> {
      String qs = exchange.getRequestURI().getRawQuery();
      var pb = new ProcessBuilder("git", "http-backend");
      var env = pb.environment();
      env.put("GIT_PROJECT_ROOT", remote.toString());
      env.put("PATH_INFO", exchange.getRequestURI().getPath());
      env.put("REQUEST_METHOD", exchange.getRequestMethod());
      env.put("GIT_HTTP_EXPORT_ALL", "1");
      env.put("REMOTE_ADDR", "127.0.0.1");
      if (qs != null) env.put("QUERY_STRING", qs);
      String requestType = exchange.getRequestHeaders().getFirst("Content-Type");
      if (requestType != null) env.put("CONTENT_TYPE", requestType);
      Process cgi = pb.start();
      exchange.getRequestBody().transferTo(cgi.getOutputStream());
      cgi.getOutputStream().close();
      byte[] raw = cgi.getInputStream().readAllBytes();
      try {
        cgi.waitFor();
      } catch (InterruptedException ie) {
        Thread.currentThread().interrupt();
      }
      String head = new String(raw, java.nio.charset.StandardCharsets.ISO_8859_1);
      int split = head.indexOf("\r\n\r\n");
      int status = 200;
      String type = "application/octet-stream";
      for (String line : head.substring(0, split).split("\r\n")) {
        if (line.toLowerCase().startsWith("status:")) status = Integer.parseInt(
          line.substring(7).trim().split(" ")[0]
        );
        if (line.toLowerCase().startsWith("content-type:")) type = line.substring(13).trim();
      }
      byte[] payload = java.util.Arrays.copyOfRange(raw, split + 4, raw.length);
      exchange.getResponseHeaders().set("Content-Type", type);
      exchange.sendResponseHeaders(status, payload.length);
      exchange.getResponseBody().write(payload);
      exchange.close();
    });
    server.start();
    try {
      var view = new SourceView();
      Path store = data.resolve("store-big");
      Exception failure = assertThrows(Exception.class, () ->
        GitImport.clone(
          store,
          view,
          "http://127.0.0.1:" + server.getAddress().getPort() + "/",
          Map.of(),
          1024 * 1024
        )
      );
      assertTrue(
        failure.getMessage().contains("monitored 1MB transfer cutoff"),
        failure.getMessage()
      );
      Thread.sleep(700);
      boolean survivor = ProcessHandle.allProcesses().anyMatch(h ->
        h
          .info()
          .commandLine()
          .map(c -> c.contains("store-big"))
          .orElse(false)
      );
      assertFalse(survivor, "git descendants survived the cutoff");
      try (var listed = Files.list(store.resolve("git-imports"))) {
        assertEquals(
          0,
          listed.filter(x -> x.getFileName().toString().startsWith("clone-")).count()
        );
      }
    } finally {
      server.stop(0);
    }
  }

  @Test
  void cleanupWaitsForCapturedProcessAndRemovesDirectory() throws Exception {
    Path partial = Files.createDirectories(data.resolve("partial"));
    Process parent = new ProcessBuilder(
      "python3",
      "-c",
      "import subprocess,time; p=subprocess.Popen(['sleep','60']); print(p.pid,flush=True); time.sleep(60)"
    ).start();
    long child = Long.parseLong(
      new java.io.BufferedReader(new java.io.InputStreamReader(parent.getInputStream())).readLine()
    );
    GitImport.killTree(parent);
    assertFalse(parent.isAlive());
    assertFalse(ProcessHandle.of(child).map(ProcessHandle::isAlive).orElse(false));
    Files.writeString(partial.resolve("partial.pack"), "fixture");
    GitImport.delete(partial);
    assertFalse(Files.exists(partial));
  }

  static void run(Path dir, String... cmd) throws Exception {
    Process p = new ProcessBuilder(cmd).directory(dir.toFile()).redirectErrorStream(true).start();
    p.getInputStream().readAllBytes();
    assertEquals(0, p.waitFor());
  }

  @Test
  void failedCloneLeavesNoManagedDirectory() throws Exception {
    var view = new SourceView();
    assertThrows(Exception.class, () ->
      GitImport.clone(data, view, "https://127.0.0.1:1/unreachable/repo.git")
    );
    try (var listed = Files.list(data.resolve("git-imports"))) {
      assertEquals(0, listed.filter(x -> x.getFileName().toString().startsWith("clone-")).count());
    }
  }
}
