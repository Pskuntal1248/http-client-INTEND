package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class CliTest {

  @TempDir
  Path temp;

  Runtime runtime;
  ByteArrayOutputStream output;

  @BeforeEach
  void setup() throws Exception {
    runtime = new Runtime(temp);
    output = new ByteArrayOutputStream();
    ObjectNode w = Json.empty(),
      r = Json.obj()
        .put("id", "r")
        .put("name", "Test")
        .put("collection", "API")
        .put("protocol", "http")
        .put("method", "POST")
        .put("url", "https://example.invalid/?token=PRIVATE")
        .put("body", "PRIVATE")
        .put("variables", "{}");
    for (String k : new String[] { "headers", "params", "assertions", "captures" })
      r.set(k, Json.arr());
    r.set("auth", Json.obj().put("kind", "none").put("secret", ""));
    ((ArrayNode) w.path("requests")).add(r);
    runtime.root.save(w);
  }

  @AfterEach
  void close() {
    runtime.close();
  }

  int run(String... args) throws Exception {
    return Cli.run(
      runtime,
      args,
      new ByteArrayInputStream(new byte[0]),
      new PrintStream(output),
      new PrintStream(new ByteArrayOutputStream())
    );
  }

  @Test
  void listAndShowDoNotSendAndRedact() throws Exception {
    assertEquals(0, run("cli", "list"));
    assertTrue(output.toString().contains("Test"));
    output.reset();
    assertEquals(0, run("cli", "show", "--request", "r"));
    assertFalse(output.toString().contains("PRIVATE"));
  }

  @Test
  void runRequiresExplicitSendAndMutationGrant() {
    assertThrows(Exception.class, () -> run("cli", "run", "--request", "r"));
    assertThrows(Exception.class, () -> run("cli", "run", "--request", "r", "--allow-send"));
    assertThrows(Exception.class, () -> run("cli", "run", "--request", "missing", "--allow-send"));
  }

  @Test
  void optionsRejectTyposDuplicatesAndInapplicableFlagsBeforeLoad() {
    for (String[] args : new String[][] {
      { "cli", "list", "--projet", "wrong" },
      { "cli", "list", "--project", "default", "--project", "other" },
      { "cli", "list", "--request", "r" },
      { "cli", "show", "--request", "r", "--allow-send" },
      { "cli", "run", "--environment" },
      { "cli", "run", "--project", " " },
      { "cli", "list", "positional" },
    })
      assertThrows(Exception.class, () -> run(args));
    assertEquals(0, output.size());
  }

  @Test
  void explicitEnvironmentOverridesPinAndUnknownEnvironmentNeverSends() throws Exception {
    var server = com.sun.net.httpserver.HttpServer.create(
      new java.net.InetSocketAddress("127.0.0.1", 0),
      0
    );
    var hits = new java.util.concurrent.atomic.AtomicInteger();
    server.createContext("/ok", e -> {
      hits.incrementAndGet();
      e.sendResponseHeaders(200, 2);
      e.getResponseBody().write("ok".getBytes());
      e.close();
    });
    server.start();
    try {
      ObjectNode w = runtime.root.load(),
        r = (ObjectNode) w.path("requests").get(0);
      r.put("method", "GET")
        .put("url", "{{BASE}}/ok")
        .put("environmentId", "local")
        .put("body", "");
      ObjectNode env = Json.obj().put("id", "ci").put("name", "CI");
      env.set(
        "values",
        Json.arr().add(Json.pair("BASE", "http://127.0.0.1:" + server.getAddress().getPort()))
      );
      ((ArrayNode) w.path("environments")).add(env);
      runtime.root.save(w);
      assertThrows(Exception.class, () ->
        run("cli", "run", "--request", "r", "--environment", "missing", "--allow-send")
      );
      assertEquals(0, hits.get());
      assertEquals(0, run("cli", "run", "--request", "r", "--environment", "ci", "--allow-send"));
      assertEquals(1, hits.get());
      assertEquals(
        "local",
        runtime.root.load().path("requests").get(0).path("environmentId").asText()
      );
    } finally {
      server.stop(0);
    }
  }
}
