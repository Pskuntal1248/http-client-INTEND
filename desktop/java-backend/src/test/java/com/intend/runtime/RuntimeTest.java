package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class RuntimeTest {

  @TempDir
  Path temp;

  Runtime rt;
  HttpServer server;
  int port;
  String token;

  @BeforeEach
  void setup() throws Exception {
    rt = new Runtime(temp);
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(
      Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r);
        t.setDaemon(true);
        return t;
      })
    );
    server.createContext("/ok", e -> {
      byte[] bytes = "{\"message\":\"ok\",\"token\":\"capture-only\"}".getBytes(
        StandardCharsets.UTF_8
      );
      e.getResponseHeaders().add("Content-Type", "application/json");
      e.sendResponseHeaders(200, bytes.length);
      e.getResponseBody().write(bytes);
      e.close();
    });
    server.createContext("/redirect", e -> {
      e.getResponseHeaders().add("Location", "/ok");
      e.sendResponseHeaders(302, -1);
      e.close();
    });
    server.createContext("/echo", e -> {
      byte[] bytes = e.getRequestBody().readAllBytes();
      e.sendResponseHeaders(201, bytes.length);
      e.getResponseBody().write(bytes);
      e.close();
    });
    server.createContext("/slow", e -> {
      try {
        Thread.sleep(3000);
        e.sendResponseHeaders(200, 0);
        e.close();
      } catch (Exception ignored) {}
    });
    server.createContext("/huge", e -> {
      byte[] bytes = new byte[Json.LIMIT + 100];
      e.sendResponseHeaders(200, bytes.length);
      try {
        e.getResponseBody().write(bytes);
      } catch (Exception ignored) {}
      e.close();
    });
    server.start();
    port = server.getAddress().getPort();
    token = Json.text(rt.dispatch("load_workspace", Json.obj(), null), "sessionToken");
  }

  @AfterEach
  void cleanup() {
    rt.close();
    server.stop(0);
  }

  ObjectNode req(String path) {
    ObjectNode r = Json.obj()
      .put("id", "request-1")
      .put("name", "Test")
      .put("collection", "Tests")
      .put("protocol", "http")
      .put("method", "GET")
      .put("url", "http://127.0.0.1:" + port + path)
      .put("body", "")
      .put("variables", "{}")
      .put("notes", "");
    for (String k : new String[] { "params", "headers", "assertions", "captures" })
      r.set(k, Json.arr());
    r.set("auth", Json.obj().put("kind", "none").put("username", "").put("secret", ""));
    return r;
  }

  JsonNode call(String name, ObjectNode args) throws Exception {
    return rt.dispatch(name, args, token);
  }

  String start(ObjectNode r) throws Exception {
    ObjectNode args = Json.obj();
    args.set("request", r);
    args.set("environment", Json.empty().path("environments").get(0));
    return call("start_request", args).asText();
  }

  JsonNode waitRun(String id) throws Exception {
    for (int i = 0; i < 200; i++) {
      JsonNode r = call("poll_run", Json.obj().put("id", id));
      if (!java.util.Set.of("connecting", "running").contains(Json.text(r, "state"))) return r;
      Thread.sleep(20);
    }
    throw new AssertionError("Run did not settle");
  }

  @Test
  void runSnapshotHasOriginalNameAndStartTime() throws Exception {
    long before = System.currentTimeMillis();
    String id = start(req("/ok"));
    JsonNode result = waitRun(id);
    assertEquals("Test", result.path("requestName").asText());
    assertTrue(result.path("startedAt").asLong() >= before);
    assertTrue(result.path("startedAt").asLong() <= System.currentTimeMillis());
  }

  @Test
  void httpAssertionsCaptures() throws Exception {
    ObjectNode r = req("/ok");
    ((ArrayNode) r.path("assertions")).add(
      Json.obj().put("target", "/message").put("operator", "equals").put("expected", "ok")
    );
    ((ArrayNode) r.path("captures")).add(Json.pair("TOKEN", "/token"));
    JsonNode result = waitRun(start(r));
    assertEquals("complete", Json.text(result, "state"));
    assertEquals(200, result.path("status").asInt());
    assertTrue(result.at("/tests/0/passed").asBoolean());
    assertTrue(result.path("body").asText().contains("capture-only"));
  }

  @Test
  void noRedirect() throws Exception {
    JsonNode result = waitRun(start(req("/redirect")));
    assertEquals(302, result.path("status").asInt());
    assertEquals("", Json.text(result, "body"));
  }

  @Test
  void explicitJsonCommentBodyStripsOnlyComments() throws Exception {
    ObjectNode r = req("/echo")
      .put("method", "POST")
      .put("jsonComments", true)
      .put(
        "body",
        "{\n// omit me\n\"url\":\"https://example.com/a/*literal*/\",/* comment */\"ok\":true}"
      );
    JsonNode result = waitRun(start(r));
    assertEquals("complete", Json.text(result, "state"));
    assertEquals(
      "https://example.com/a/*literal*/",
      Json.parse(Json.text(result, "body")).path("url").asText()
    );
    assertFalse(Json.text(result, "body").contains("omit me"));
  }

  @Test
  void invalidJsonCommentBodyDoesNotSend() throws Exception {
    ObjectNode r = req("/echo")
      .put("method", "POST")
      .put("jsonComments", true)
      .put("body", "{\"a\":1,}");
    JsonNode result = waitRun(start(r));
    assertEquals("error", Json.text(result, "state"));
    assertEquals(0, result.path("status").asInt());
  }

  @Test
  void rawBodyModeNeverSilentlyStripsComments() throws Exception {
    String raw = "{ /* raw text */ }";
    ObjectNode r = req("/echo").put("method", "POST").put("body", raw);
    assertEquals(raw, Json.text(waitRun(start(r)), "body"));
  }

  @Test
  void graphqlEnvelope() throws Exception {
    ObjectNode r = req("/echo")
      .put("protocol", "graphql")
      .put("body", "query { sample }")
      .put("variables", "{\"id\":1}")
      .put("operationName", "Sample");
    JsonNode result = waitRun(start(r));
    JsonNode body = Json.parse(Json.text(result, "body"));
    assertEquals("query { sample }", body.path("query").asText());
    assertEquals(1, body.at("/variables/id").asInt());
    assertEquals("Sample", body.path("operationName").asText());
  }

  @Test
  void rejectsCredentialsAndUnresolved() throws Exception {
    JsonNode result = waitRun(start(req("/ok").put("url", "http://user:pass@localhost/")));
    assertEquals("error", Json.text(result, "state"));
    assertFalse(Json.text(result, "error").contains("pass"));
    result = waitRun(start(req("/ok").put("url", "{{MISSING}}")));
    assertEquals("error", Json.text(result, "state"));
  }

  @Test
  void responseLimit() throws Exception {
    JsonNode result = waitRun(start(req("/huge")));
    assertEquals("error", Json.text(result, "state"));
    assertTrue(Json.text(result, "error").contains("2 MB"));
  }

  @Test
  void cancellationAndDuplicateGuard() throws Exception {
    String id = start(req("/slow"));
    assertThrows(IllegalArgumentException.class, () -> start(req("/slow")));
    call("cancel_run", Json.obj().put("id", id));
    assertEquals("cancelled", Json.text(waitRun(id), "state"));
  }

  @Test
  void rotatedSessionRejectsOldCommands() throws Exception {
    String old = token;
    token = Json.text(rt.dispatch("load_workspace", Json.obj(), null), "sessionToken");
    assertNotEquals(old, token);
    assertThrows(IllegalArgumentException.class, () ->
      rt.dispatch("set_secret", Json.obj().put("key", "x").put("value", "bad"), old)
    );
  }

  @Test
  void saveRedactsSecretsAndKeepsBackup() throws Exception {
    ObjectNode w = Json.empty();
    ObjectNode r = req("/ok");
    ((ObjectNode) r.path("auth")).put("secret", "do-not-save");
    ((ArrayNode) r.path("headers")).add(Json.pair("Authorization", "do-not-save"));
    ((ArrayNode) w.path("requests")).add(r);
    ObjectNode args = Json.obj();
    args.set("workspace", w);
    call("save_workspace", args);
    String contents = Files.readString(temp.resolve("workspace-v3.json"));
    assertFalse(contents.contains("do-not-save"));
    call("save_workspace", args);
    assertTrue(Files.exists(temp.resolve("workspace-v3.previous.json")));
  }

  @Test
  void corruptPrimaryAndMissingPrimaryFailClosed() throws Exception {
    Files.writeString(temp.resolve("workspace-v3.json"), "broken");
    ObjectNode args = Json.obj();
    args.set("workspace", Json.empty());
    assertThrows(Exception.class, () -> call("save_workspace", args));
    assertEquals("broken", Files.readString(temp.resolve("workspace-v3.json")));
    Files.delete(temp.resolve("workspace-v3.json"));
    Files.writeString(temp.resolve("workspace-v3.previous.json"), "only-evidence");
    assertThrows(Exception.class, () -> call("save_workspace", args));
    assertFalse(Files.exists(temp.resolve("workspace-v3.json")));
  }

  @Test
  void projectIsolationAndPathValidation() throws Exception {
    JsonNode p = call(
      "create_project",
      Json.obj().put("name", "Two").put("description", "isolated")
    );
    String id = Json.text(p, "id");
    assertTrue(Files.exists(temp.resolve("projects").resolve(id).resolve("workspace-v3.json")));
    assertThrows(Exception.class, () ->
      rt.dispatch("load_workspace", Json.obj().put("projectId", "../../bad"), null)
    );
    assertEquals(2, call("list_projects", Json.obj()).size());
  }

  @Test
  void requestContextAndPatchBoundary() throws Exception {
    ObjectNode r = req("/ok")
      .put("url", "https://example.com/path?token=private")
      .put("body", "{\"password\":\"private\",\"public\":1}");
    ((ArrayNode) r.path("headers")).add(Json.pair("X-Api-Key", "private"));
    String context = Assistant.context(r, true).toString();
    assertFalse(context.contains("private"));
    assertTrue(context.contains("path"));
    assertTrue(context.contains("redacted"));
    assertEquals("[Unresolved or invalid URL omitted]", Json.safeUrl("https://{{BASE}}/?secret=x"));
  }

  @Test
  void remoteConsentRequiredBeforeNetwork() throws Exception {
    ObjectNode input = Json.obj()
      .put("provider", "openai")
      .put("model", "fixture")
      .put("prompt", "debug")
      .put("allowRemote", false);
    input.set("request", req("/ok"));
    ObjectNode args = Json.obj();
    args.set("input", input);
    Exception e = assertThrows(IllegalArgumentException.class, () -> call("ask_agent", args));
    assertTrue(e.getMessage().contains("disclosure"));
  }

  @Test
  void jwtSignsAtSendAndNeverPersistsKey() throws Exception {
    ObjectNode r = req("/echo").put("method", "POST");
    ((ObjectNode) r.path("auth")).put("kind", "jwt").put("claims", "{\"sub\":\"fixture\"}");
    call(
      "set_secret",
      Json.obj()
        .put("key", "request:request-1:auth")
        .put("value", "test-fixture-signing-secret-32bytes")
    );
    assertEquals("complete", Json.text(waitRun(start(r)), "state"));
    ObjectNode w = Json.empty();
    ((ArrayNode) w.path("requests")).add(r);
    ObjectNode args = Json.obj();
    args.set("workspace", w);
    call("save_workspace", args);
    assertFalse(
      Files.readString(temp.resolve("workspace-v3.json")).contains("test-fixture-signing-secret")
    );
  }

  @Test
  void backupContainsLastCompleteSave() throws Exception {
    Store store = new Store(temp);
    ObjectNode first = Json.empty().put("name", "First"),
      second = Json.empty().put("name", "Second");
    store.save(first);
    store.save(second);
    assertEquals(
      "First",
      Json.parse(Files.readString(temp.resolve("workspace-v3.previous.json")))
        .path("name")
        .asText()
    );
    assertEquals("Second", store.load().path("name").asText());
    try (var paths = Files.list(temp)) {
      assertFalse(paths.anyMatch(p -> p.getFileName().toString().startsWith(".intend-backup-")));
    }
  }

  @Test
  void unknownSecretFieldsAndMissingEnvNeverPersist() throws Exception {
    ObjectNode w = Json.empty(),
      r = req("/ok");
    ((ObjectNode) r.path("auth")).put("refreshToken", "PRIVATE");
    ((ArrayNode) w.path("requests")).add(r);
    ObjectNode bad = w;
    assertThrows(Exception.class, () -> new Store(temp).save(bad));
    assertFalse(Files.exists(temp.resolve("workspace-v3.json")));
    ((ObjectNode) r.path("auth")).remove("refreshToken");
    r.put("environmentId", "missing");
    assertThrows(Exception.class, () -> Json.validateWorkspace(bad));
  }

  @Test
  void environmentColorIsBoundedAndPersists() throws Exception {
    ObjectNode w = Json.empty();
    ((ObjectNode) w.path("environments").get(0)).put("color", "amber");
    Store store = new Store(temp);
    store.save(w);
    assertEquals("amber", store.load().path("environments").get(0).path("color").asText());
    ((ObjectNode) w.path("environments").get(0)).put("color", "url(https://example.invalid)");
    assertThrows(Exception.class, () -> store.save(w));
  }

  @Test
  void strictWorkspaceValidation() {
    ObjectNode w = Json.empty();
    w.put("selectedEnvironment", "missing");
    ObjectNode bad = w;
    assertThrows(IllegalArgumentException.class, () -> Json.validateWorkspace(bad));
    w = Json.empty();
    ((ArrayNode) w.path("requests")).add(req("/ok")).add(req("/ok"));
    ObjectNode finalW = w;
    assertThrows(IllegalArgumentException.class, () -> Json.validateWorkspace(finalW));
  }

  @Test
  void interpolationIsSinglePassBoundedAndValueSafe() {
    assertEquals(
      "{{OTHER}}",
      Json.interpolate(
        "{{VALUE}}",
        java.util.Map.of("VALUE", "{{OTHER}}", "OTHER", "do-not-expand")
      )
    );
    assertEquals(
      "$1\\literal",
      Json.interpolate("{{VALUE}}", java.util.Map.of("VALUE", "$1\\literal"))
    );
    assertThrows(IllegalArgumentException.class, () ->
      Json.interpolate("{{X}}".repeat(40), java.util.Map.of("X", "a".repeat(65536)))
    );
    assertThrows(IllegalArgumentException.class, () ->
      Json.interpolate("{{X}}".repeat(20), java.util.Map.of("X", "界".repeat(65536)))
    );
    assertThrows(IllegalArgumentException.class, () ->
      Json.interpolate("{{MISSING}}", java.util.Map.of())
    );
    assertThrows(IllegalArgumentException.class, () ->
      Json.url("http://localhost/" + "a".repeat(8192), false)
    );
  }

  @Test
  void expandedBodiesAndHeadersRejectBeforeNetwork() throws Exception {
    call("set_secret", Json.obj().put("key", "env:local:SECRET").put("value", "a".repeat(65536)));
    ObjectNode env = Json.empty().path("environments").get(0).deepCopy();
    ((ArrayNode) env.path("values")).add(Json.pair("SECRET", "").put("secret", true));
    ObjectNode r = req("/echo").put("method", "POST").put("body", "{{SECRET}}".repeat(40));
    ObjectNode args = Json.obj();
    args.set("request", r);
    args.set("environment", env);
    JsonNode result = waitRun(call("start_request", args).asText());
    assertEquals(0, result.path("status").asInt());
    assertTrue(Json.text(result, "error").contains("Expanded template"));
    r.put("body", "");
    ((ArrayNode) r.path("headers")).add(Json.pair("X-Expanded", "{{SECRET}}x"));
    result = waitRun(call("start_request", args).asText());
    assertEquals(0, result.path("status").asInt());
    assertTrue(Json.text(result, "error").contains("64 KB"));
  }

  @Test
  void dynamicTagsResolveOncePerExecution() throws Exception {
    ObjectNode r = req("/echo")
      .put("method", "POST")
      .put(
        "body",
        "{\"a\":\"{{uuid}}\",\"b\":\"{{uuid}}\",\"seconds\":{{timestamp}},\"millis\":{{timestampMs}},\"iso\":\"{{isoTimestamp}}\",\"random\":{{randomInt}}}"
      );
    JsonNode first = Json.parse(Json.text(waitRun(start(r)), "body")),
      second = Json.parse(Json.text(waitRun(start(r)), "body"));
    assertEquals(first.path("a"), first.path("b"));
    assertNotEquals(first.path("a"), second.path("a"));
    java.util.UUID.fromString(first.path("a").asText());
    assertEquals(first.path("seconds").asLong(), first.path("millis").asLong() / 1000);
    assertEquals(
      first.path("millis").asLong(),
      java.time.Instant.parse(first.path("iso").asText()).toEpochMilli()
    );
    assertTrue(first.path("random").asInt() >= 0 && first.path("random").asInt() < 1_000_000);
  }

  @Test
  void commonSecretNamesNeverSaveOrEnterAssistantContext() throws Exception {
    ObjectNode w = Json.empty(),
      r = req("/ok");
    for (String name : java.util.List.of("passphrase", "passwd", "private_key", "session")) {
      ((ArrayNode) w.path("environments").get(0).path("values")).add(
        Json.pair(name, "PRIVATE-" + name)
      );
      ((ArrayNode) r.path("headers")).add(Json.pair(name, "PRIVATE-" + name));
    }
    ((ArrayNode) w.path("requests")).add(r);
    new Store(temp).save(w);
    String saved = Files.readString(temp.resolve("workspace-v3.json"));
    assertFalse(saved.contains("PRIVATE-"));
    assertFalse(Assistant.context(r, true).toString().contains("PRIVATE-"));
  }

  @Test
  void customApiHeaderIsExplicitSecretAndValidated() throws Exception {
    server.createContext("/custom-auth", e -> {
      String value = e.getRequestHeaders().getFirst("X-Custom-Credential");
      byte[] body = (value == null ? "missing" : "present").getBytes(StandardCharsets.UTF_8);
      e.sendResponseHeaders(200, body.length);
      e.getResponseBody().write(body);
      e.close();
    });
    ObjectNode r = req("/custom-auth");
    ((ObjectNode) r.path("auth")).put("kind", "apiKey").put("headerName", "X-Custom-Credential");
    call("set_secret", Json.obj().put("key", "request:request-1:auth").put("value", "fixture-key"));
    assertEquals("present", Json.text(waitRun(start(r)), "body"));
    for (String bad : java.util.List.of("Host", "Content-Length", "bad\r\nheader")) {
      ((ObjectNode) r.path("auth")).put("headerName", bad);
      var result = waitRun(start(r));
      assertEquals(0, result.path("status").asInt());
      assertTrue(Json.text(result, "error").contains("header name"));
    }
  }

  @Test
  void thousandJsonPointerAssertionsOnLargeRealResponse() throws Exception {
    ObjectNode r = req("/echo")
      .put("method", "POST")
      .put("body", "{\"nested\":{\"id\":\"ok\"},\"padding\":\"" + "a".repeat(1_000_000) + "\"}");
    for (int n = 0; n < 1000; n++) ((ArrayNode) r.path("assertions")).add(
      Json.obj().put("target", "/nested/id").put("operator", "equals").put("expected", "ok")
    );
    long before = System.nanoTime();
    var result = waitRun(start(r));
    assertEquals("complete", result.path("state").asText());
    assertEquals(1000, result.path("tests").size());
    for (var row : result.path("tests")) assertTrue(row.path("passed").asBoolean());
    System.out.println(
      "Real HTTP 1MB / 1000 assertions complete ms=" + (System.nanoTime() - before) / 1_000_000
    );
  }

  @Test
  void graphqlVariablesExpandStringLeavesWithoutJsonInjection() throws Exception {
    ObjectNode r = req("/echo")
      .put("protocol", "graphql")
      .put("body", "query { id }")
      .put(
        "variables",
        "{\"id\":\"{{VALUE}}\",\"uuid\":\"{{uuid}}\",\"again\":\"{{uuid}}\",\"number\":7}"
      );
    ObjectNode env = Json.empty().path("environments").get(0).deepCopy();
    ((ArrayNode) env.path("values")).add(Json.pair("VALUE", "\"},\"extra\":true,\"x\":\""));
    ObjectNode args = Json.obj();
    args.set("request", r);
    args.set("environment", env);
    var result = waitRun(call("start_request", args).asText());
    assertEquals("complete", result.path("state").asText());
    var variables = Json.parse(result.path("body").asText()).path("variables");
    assertEquals(4, variables.size());
    assertEquals("\"},\"extra\":true,\"x\":\"", variables.path("id").asText());
    assertEquals(variables.path("uuid"), variables.path("again"));
    assertEquals(7, variables.path("number").asInt());
    assertTrue(r.path("variables").asText().contains("{{VALUE}}"));
    r.put("variables", "{\"id\":\"{{MISSING}}\"}");
    var failure = waitRun(call("start_request", args).asText());
    assertEquals(0, failure.path("status").asInt());
    assertEquals("error", failure.path("state").asText());
  }

  @Test
  void actualResponseHeaderAssertions() throws Exception {
    ObjectNode r = req("/ok");
    ((ArrayNode) r.path("assertions"))
      .add(
        Json.obj()
          .put("target", "header:CONTENT-TYPE")
          .put("operator", "contains")
          .put("expected", "application/json")
      )
      .add(Json.obj().put("target", "header:absent").put("operator", "exists").put("expected", ""));
    var result = waitRun(start(r));
    assertTrue(result.at("/tests/0/passed").asBoolean());
    assertFalse(result.at("/tests/1/passed").asBoolean());
  }

  @Test
  void urlEncodedFormKeepsDuplicateOrderUnicodeAndSessionSecrets() throws Exception {
    ObjectNode r = req("/echo")
      .put("method", "POST")
      .put("bodyMode", "urlencoded")
      .put("body", "{{IGNORED_RAW}}");
    r.set(
      "form",
      Json.arr()
        .add(Json.pair("name", "a b+&雪"))
        .add(Json.pair("name", "second"))
        .add(Json.pair("password", "not-used").put("secret", true))
        .add(Json.pair("skip", "no").put("enabled", false))
    );
    call(
      "set_secret",
      Json.obj().put("key", "request:request-1:form:password").put("value", "fixture-private")
    );
    var result = waitRun(start(r));
    assertEquals("complete", result.path("state").asText());
    assertEquals(
      "name=a+b%2B%26%E9%9B%AA&name=second&password=fixture-private",
      result.path("body").asText()
    );
    ObjectNode w = Json.empty();
    ((ArrayNode) w.path("requests")).add(r);
    new Store(temp).save(w);
    String saved = Files.readString(temp.resolve("workspace-v3.json"));
    assertFalse(saved.contains("not-used"));
    assertFalse(saved.contains("fixture-private"));
    r.put("jsonComments", true);
    assertEquals(0, waitRun(start(r)).path("status").asInt());
  }

  @Test
  void overallTimeoutCoversSlowBodyAndDoesNotReportComplete() throws Exception {
    java.util.concurrent.atomic.AtomicInteger calls =
      new java.util.concurrent.atomic.AtomicInteger();
    server.createContext("/slow-body", x -> {
      try {
        calls.incrementAndGet();
        x.sendResponseHeaders(200, 0);
        x.getResponseBody().write("partial".getBytes());
        x.getResponseBody().flush();
        Thread.sleep(1500);
        x.getResponseBody().write("late".getBytes());
      } catch (Exception ignored) {
      } finally {
        x.close();
      }
    });
    long before = System.nanoTime();
    var result = waitRun(start(req("/slow-body").put("timeoutMs", 250)));
    assertEquals("error", result.path("state").asText());
    assertTrue(result.path("error").asText().contains("Overall request timeout"));
    assertTrue((System.nanoTime() - before) / 1000000 < 1300);
    assertEquals(1, calls.get());
    assertEquals("", result.path("body").asText());
    assertThrows(Exception.class, () -> start(req("/ok").put("timeoutMs", 99)));
    assertThrows(Exception.class, () -> start(req("/ok").put("timeoutMs", 300001)));
  }

  @Test
  void awsSignsActualRawPayloadAndScrubsSecret() throws Exception {
    java.util.concurrent.atomic.AtomicInteger calls =
      new java.util.concurrent.atomic.AtomicInteger();
    server.createContext("/aws", x -> {
      try {
        calls.incrementAndGet();
        byte[] body = x.getRequestBody().readAllBytes();
        var headers = new java.util.LinkedHashMap<String, String>();
        String content = x.getRequestHeaders().getFirst("Content-Type");
        if (content != null) headers.put("content-type", content);
        String date = x.getRequestHeaders().getFirst("X-Amz-Date"),
          auth = x.getRequestHeaders().getFirst("Authorization");
        java.time.Instant instant = java.time.LocalDateTime.parse(
          date,
          java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
        ).toInstant(java.time.ZoneOffset.UTC);
        AwsSigV4.sign(
          java.net.URI.create("http://127.0.0.1:" + port + "/aws?b=2&a=1"),
          "POST",
          body,
          headers,
          "AKIDEXAMPLE",
          "fixture-secret",
          "us-east-1",
          "execute-api",
          "fixture-session",
          instant
        );
        byte[] response = (
          headers.get("authorization").equals(auth) ? "signature-matched" : "failed"
        ).getBytes();
        x.sendResponseHeaders(200, response.length);
        x.getResponseBody().write(response);
      } catch (Exception error) {
        x.sendResponseHeaders(500, -1);
      } finally {
        x.close();
      }
    });
    var r = req("/aws?b=2&a=1").put("method", "POST").put("body", "{\"x\":1}");
    ((ObjectNode) r.path("auth"))
      .put("kind", "awsSigV4")
      .put("username", "AKIDEXAMPLE")
      .put("region", "us-east-1")
      .put("service", "execute-api");
    call(
      "set_secret",
      Json.obj().put("key", "request:request-1:auth").put("value", "fixture-secret")
    );
    call(
      "set_secret",
      Json.obj().put("key", "request:request-1:awsSessionToken").put("value", "fixture-session")
    );
    assertEquals("signature-matched", waitRun(start(r)).path("body").asText());
    assertEquals(1, calls.get());
    r.put("protocol", "websocket");
    assertThrows(Exception.class, () -> start(r));
    r.put("protocol", "http");
    ((ObjectNode) r.path("auth")).put("service", "s3");
    assertEquals(0, waitRun(start(r)).path("status").asInt());
    assertEquals(1, calls.get());
  }

  @Test
  void digestTwoExplicitExchangesBoundedToSameURL() throws Exception {
    java.util.concurrent.atomic.AtomicInteger calls =
      new java.util.concurrent.atomic.AtomicInteger();
    String challenge =
      "Digest realm=\"fixture\", nonce=\"fixed-test-nonce\", algorithm=SHA-256, qop=\"auth\"";
    server.createContext("/digest", x -> {
      calls.incrementAndGet();
      String auth = x.getRequestHeaders().getFirst("Authorization");
      if (auth == null) {
        x.getResponseHeaders().set("WWW-Authenticate", challenge);
        x.sendResponseHeaders(401, -1);
      } else try {
        var matcher = java.util.regex.Pattern.compile("cnonce=\"([^\"]+)\"").matcher(auth);
        Json.require(matcher.find(), "cnonce missing");
        String expected = DigestAuth.authorization(
          challenge,
          "GET",
          java.net.URI.create("http://localhost/digest"),
          "fixture-user",
          "fixture-password",
          matcher.group(1)
        );
        byte[] b = (expected.equals(auth) ? "matched" : "bad").getBytes();
        x.sendResponseHeaders(200, b.length);
        x.getResponseBody().write(b);
      } catch (Exception error) {
        x.sendResponseHeaders(500, -1);
      } finally {
        x.close();
      }
    });
    var r = req("/digest");
    ((ObjectNode) r.path("auth")).put("kind", "digest").put("username", "fixture-user");
    call(
      "set_secret",
      Json.obj().put("key", "request:request-1:auth").put("value", "fixture-password")
    );
    var response = waitRun(start(r));
    assertEquals(2, calls.get());
    assertEquals("complete", response.path("state").asText());
    assertEquals("matched", response.path("body").asText());
    assertTrue(response.path("warnings").toString().contains("one authenticated"));
    r.put("bodyMode", "multipart");
    assertThrows(Exception.class, () -> start(r));
  }

  @Test
  void digestUnsupportedChallengeNeverResends() throws Exception {
    java.util.concurrent.atomic.AtomicInteger calls =
      new java.util.concurrent.atomic.AtomicInteger();
    server.createContext("/digest-md5", x -> {
      calls.incrementAndGet();
      x.getResponseHeaders().set(
        "WWW-Authenticate",
        "Digest realm=x, nonce=n, algorithm=SHA-UNKNOWN, qop=auth"
      );
      x.sendResponseHeaders(401, -1);
      x.close();
    });
    var r = req("/digest-md5");
    ((ObjectNode) r.path("auth")).put("kind", "digest").put("username", "fixture-user");
    call(
      "set_secret",
      Json.obj().put("key", "request:request-1:auth").put("value", "fixture-password")
    );
    assertEquals("error", waitRun(start(r)).path("state").asText());
    assertEquals(1, calls.get());
  }

  @Test
  void cookieCaptureExplicitAndOptinOnlyAtActualDestination() throws Exception {
    server.createContext("/cookie", x -> {
      String cookie = x.getRequestHeaders().getFirst("Cookie");
      byte[] b = (cookie == null ? "absent" : cookie).getBytes();
      x.getResponseHeaders().set(
        "Set-Cookie",
        "sid=fixture-private; Path=/; HttpOnly; Max-Age=3600"
      );
      x.sendResponseHeaders(200, b.length);
      x.getResponseBody().write(b);
      x.close();
    });
    var r = req("/cookie");
    String first = start(r);
    assertEquals("absent", waitRun(first).path("body").asText());
    assertEquals(0, call("session_cookie_summary", Json.obj()).path("count").asInt());
    var args = Json.obj().put("id", first).put("expectedUrl", Json.text(r, "url"));
    args.set("request", r);
    call("import_response_cookies", args);
    assertEquals("absent", waitRun(start(r)).path("body").asText());
    r.put("useSessionCookies", true);
    assertEquals("sid=fixture-private", waitRun(start(r)).path("body").asText());
    assertFalse(call("session_cookie_summary", Json.obj()).toString().contains("fixture-private"));
    call("clear_session_cookies", Json.obj());
    assertEquals("absent", waitRun(start(r)).path("body").asText());
  }

  @Test
  void headerDeadlineStopsSlowHeadersButNotSlowBody() throws Exception {
    var calls = new java.util.concurrent.atomic.AtomicInteger();
    server.createContext("/delayed-headers", x -> {
      try {
        calls.incrementAndGet();
        Thread.sleep(1100);
        x.sendResponseHeaders(200, -1);
      } catch (Exception ignored) {
      } finally {
        x.close();
      }
    });
    var result = waitRun(
      start(req("/delayed-headers").put("headerTimeoutMs", 200).put("timeoutMs", 3000))
    );
    assertEquals("error", Json.text(result, "state"));
    assertTrue(Json.text(result, "error").contains("header timeout"));
    assertEquals(1, calls.get());
    assertEquals("", Json.text(result, "body"));
    server.createContext("/prompt-headers", x -> {
      try {
        x.sendResponseHeaders(200, 0);
        x.getResponseBody().write("first".getBytes());
        x.getResponseBody().flush();
        Thread.sleep(500);
        x.getResponseBody().write("last".getBytes());
      } catch (Exception ignored) {
      } finally {
        x.close();
      }
    });
    result = waitRun(
      start(req("/prompt-headers").put("headerTimeoutMs", 200).put("timeoutMs", 3000))
    );
    assertEquals("complete", Json.text(result, "state"));
    assertEquals("firstlast", Json.text(result, "body"));
    assertThrows(Exception.class, () -> start(req("/ok").put("headerTimeoutMs", 99)));
    assertThrows(Exception.class, () -> start(req("/ok").put("headerTimeoutMs", 4294967496L)));
    Json.validateRequest(req("/ok").put("headerTimeoutMs", 200).put("protocol", "websocket"));
  }

  @Test
  void folderValuesActuallyExpandAndEnvironmentWins() throws Exception {
    var save = Json.obj().put("path", "Tests");
    save.set("values", Json.arr().add(Json.obj().put("key", "message").put("value", "folder")));
    call("save_folder_variables", save);
    var r = req("/echo").put("method", "POST").put("body", "{{message}}");
    assertEquals("folder", Json.text(waitRun(start(r)), "body"));
    ObjectNode args = Json.obj();
    args.set("request", r);
    var env = Json.empty().path("environments").get(0).deepCopy();
    ((ArrayNode) env.path("values")).add(Json.pair("message", "environment"));
    args.set("environment", env);
    assertEquals("environment", Json.text(waitRun(call("start_request", args).asText()), "body"));
  }

  @Test
  void digestPostBodyReplayedOnceAndStaleDoesNotRetry() throws Exception {
    java.util.concurrent.atomic.AtomicInteger count =
        new java.util.concurrent.atomic.AtomicInteger(),
      bodies = new java.util.concurrent.atomic.AtomicInteger(),
      matched = new java.util.concurrent.atomic.AtomicInteger();
    String challenge = "Digest realm=fixture,nonce=fixed,algorithm=MD5-sess,qop=auth";
    server.createContext("/digest-post", e -> {
      count.incrementAndGet();
      if (
        new String(e.getRequestBody().readAllBytes(), StandardCharsets.UTF_8).equals("fixture-body")
      ) bodies.incrementAndGet();
      String auth = e.getRequestHeaders().getFirst("Authorization");
      boolean ok = false;
      if (auth != null) try {
        String cnonce = DigestAuth.parse(auth).get("cnonce");
        ok = auth.equals(
          DigestAuth.authorization(challenge, "POST", e.getRequestURI(), "user", "password", cnonce)
        );
      } catch (Exception ignored) {}
      e.getResponseHeaders().set("WWW-Authenticate", challenge + ",stale=true");
      e.sendResponseHeaders(401, -1);
      e.close();
      if (ok) matched.incrementAndGet();
    });
    var r = req("/digest-post");
    r.put("method", "POST").put("body", "fixture-body");
    ((ObjectNode) r.path("auth")).put("kind", "digest").put("username", "user");
    call("set_secret", Json.obj().put("key", "request:request-1:auth").put("value", "password"));
    var result = waitRun(start(r));
    assertEquals(401, result.path("status").asInt());
    assertEquals(2, count.get());
    assertEquals(2, bodies.get());
    assertEquals(1, matched.get());
  }

  @Test
  void missingDigestPasswordRefusesBeforeAnyWire() throws Exception {
    java.util.concurrent.atomic.AtomicInteger count =
      new java.util.concurrent.atomic.AtomicInteger();
    server.createContext("/digest-missing", e -> {
      count.incrementAndGet();
      e.sendResponseHeaders(200, -1);
      e.close();
    });
    var r = req("/digest-missing");
    ((ObjectNode) r.path("auth")).put("kind", "digest").put("username", "user");
    var result = waitRun(start(r));
    assertEquals("error", result.path("state").asText());
    assertEquals(0, count.get());
  }
}
