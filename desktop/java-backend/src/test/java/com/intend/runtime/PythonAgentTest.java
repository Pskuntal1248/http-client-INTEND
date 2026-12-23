package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class PythonAgentTest {

  @TempDir
  Path temp;

  Engine engine;
  HttpServer server;
  String base;
  AtomicInteger calls = new AtomicInteger();
  volatile String secondPayload = "";

  @BeforeEach
  void setup() throws Exception {
    engine = new Engine(new Store(temp));
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(
      Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r);
        t.setDaemon(true);
        return t;
      })
    );
    server.start();
    base = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
  }

  @AfterEach
  void clean() {
    engine.close();
    server.stop(0);
  }

  ObjectNode req() {
    ObjectNode r = Json.obj()
      .put("id", "one")
      .put("name", "Fixture")
      .put("collection", "Tests")
      .put("method", "GET")
      .put("protocol", "http")
      .put("url", "https://example.com/private?token=do-not-disclose")
      .put("body", "{\"password\":\"do-not-disclose\"}")
      .put("variables", "{}")
      .put("notes", "");
    for (String k : new String[] { "headers", "params", "assertions", "captures" })
      r.set(k, Json.arr());
    r.set(
      "auth",
      Json.obj().put("kind", "bearer").put("username", "").put("secret", "do-not-disclose")
    );
    return r;
  }

  ObjectNode input() {
    ObjectNode i = Json.obj()
      .put("provider", "custom")
      .put("baseUrl", base)
      .put("model", "fixture-only")
      .put("prompt", "inspect")
      .put("includeBody", true)
      .put("includeResponse", false)
      .put("allowRemote", false)
      .put("agentLayer", "python");
    i.set("request", req());
    return i;
  }

  static ObjectNode tool(String name, String args) {
    ObjectNode c = Json.obj().put("id", name).put("type", "function");
    c.set("function", Json.obj().put("name", name).put("arguments", args));
    return c;
  }

  void reply(HttpExchange e, JsonNode body) throws Exception {
    byte[] bytes = Json.M.writeValueAsBytes(body);
    e.sendResponseHeaders(200, bytes.length);
    e.getResponseBody().write(bytes);
    e.close();
  }

  @Test
  void pythonLayerOrchestratesToolsProposalsAndRedaction() throws Exception {
    server.createContext("/v1/chat/completions", e -> {
      try {
        int n = calls.incrementAndGet();
        if (n == 2) secondPayload = new String(
          e.getRequestBody().readAllBytes(),
          StandardCharsets.UTF_8
        );
        ObjectNode m = Json.obj().put("role", "assistant");
        if (n == 1) {
          m.put("content", "");
          m.set(
            "tool_calls",
            Json.arr()
              .add(tool("lint_request", "{}"))
              .add(tool("propose_request_patch", "{\"notes\":\"Review auth before sending.\"}"))
          );
        } else m.put("content", "Python layer answer.");
        reply(e, Json.obj().set("choices", Json.arr().add(Json.obj().set("message", m))));
      } catch (Exception ex) {
        e.close();
      }
    });
    JsonNode out = engine.assistant.ask(input());
    assertEquals("Python layer answer.", Json.text(out, "answer"));
    assertEquals(2, calls.get());
    assertEquals(2, out.path("modelCalls").asInt());
    assertEquals("python", Json.text(out, "agentLayer"));
    assertEquals(2, out.path("steps").size());
    assertEquals("lint_request", Json.text(out.path("steps").get(0), "tool"));
    assertTrue(out.path("steps").get(0).path("result").toString().contains("GET/HEAD body"));
    assertEquals("Review auth before sending.", out.at("/proposal/notes").asText());
    assertTrue(secondPayload.contains("GET/HEAD body"));
    assertFalse(secondPayload.contains("do-not-disclose"));
    assertTrue(engine.runs.isEmpty());
    assertFalse(Files.exists(temp.resolve("workspace-v3.json")));
  }

  @Test
  void pythonLayerStreamsToolsAndAnswer() throws Exception {
    server.createContext("/v1/chat/completions", e -> {
      try {
        int n = calls.incrementAndGet();
        String posted = new String(e.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(posted.contains("\"stream\":true"));
        String events;
        if (n == 1) {
          events =
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"s1\",\"type\":\"function\",\"function\":{\"name\":\"lint_\",\"arguments\":\"{\"}}]}}]}\n\n" +
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"name\":\"request\",\"arguments\":\"}\"}}]}}]}\n\n" +
            "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"tool_calls\"}]}\n\n" +
            "data: [DONE]\n\n";
        } else {
          events =
            "data: {\"choices\":[{\"delta\":{\"content\":\"Streamed python answer.\"}}]}\n\n" +
            "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n" +
            "data: [DONE]\n\n";
        }
        byte[] bytes = events.getBytes(StandardCharsets.UTF_8);
        e.getResponseHeaders().set("Content-Type", "text/event-stream");
        e.sendResponseHeaders(200, bytes.length);
        e.getResponseBody().write(bytes);
        e.close();
      } catch (Exception ex) {
        e.close();
      }
    });
    JsonNode out = engine.assistant.ask(input().put("stream", true));
    assertEquals("Streamed python answer.", Json.text(out, "answer"));
    assertEquals(2, calls.get());
    assertEquals(2, out.path("modelCalls").asInt());
    assertEquals("python", Json.text(out, "agentLayer"));
    assertEquals("lint_request", Json.text(out.path("steps").get(0), "tool"));
  }

  @Test
  void pythonLayerRefusesUnboundMcpAndJavaRevalidates() throws Exception {
    ObjectNode i = input();
    i.set(
      "mcpTool",
      Json.obj()
        .put("endpoint", "http://127.0.0.1/")
        .put("transport", "session-json")
        .put("name", "x")
        .put("description", "y")
        .set("inputSchema", Json.obj())
    );
    assertThrows(Exception.class, () -> engine.assistant.ask(i, true));
    assertEquals(0, calls.get());
    server.createContext("/v1/chat/completions", e -> {
      try {
        calls.incrementAndGet();
        ObjectNode m = Json.obj().put("role", "assistant");
        m.set("tool_calls", Json.arr().add(tool("propose_request_patch", "{\"auth\":\"leak\"}")));
        reply(e, Json.obj().set("choices", Json.arr().add(Json.obj().set("message", m))));
      } catch (Exception ex) {
        e.close();
      }
    });
    assertThrows(Exception.class, () -> engine.assistant.ask(input()));
    assertEquals(1, calls.get());
    assertTrue(engine.runs.isEmpty());
  }

  @Test
  void pythonMcpStepOnlyProposesExactExternalCallsAndRejectsAmbiguity() throws Exception {
    var call = tool("mcp_selected_tool", "{\"projectId\":\"alpha\"}");
    var data = Json.obj().put("mcpEnabled", true);
    data.set("reply", Json.obj().set("tool_calls", Json.arr().add(call)));
    var result = PythonAgent.step(data);
    assertEquals("alpha", result.at("/externalMcp/0/arguments/projectId").asText());
    assertTrue(result.at("/steps/0/result/pendingExternalReview").asBoolean());
    assertFalse(result.toString().contains("private-tool-result"));
    assertEquals(0, calls.get());
    assertThrows(Exception.class, () -> PythonAgent.step(data.deepCopy().put("mcpEnabled", false)));
    ((ArrayNode) data.path("reply").path("tool_calls")).add(call.deepCopy());
    assertThrows(Exception.class, () -> PythonAgent.step(data));
    assertEquals(0, calls.get());
    var invalid = tool("mcp_selected_tool", "[]");
    ((ObjectNode) data.path("reply")).set("tool_calls", Json.arr().add(invalid));
    assertThrows(Exception.class, () -> PythonAgent.step(data));
    var second = call.deepCopy().put("id", "second");
    ((ObjectNode) data.path("reply")).set("tool_calls", Json.arr().add(call).add(second));
    assertEquals(2, PythonAgent.step(data).path("externalMcp").size());
    assertEquals(0, calls.get());
  }

  @Test
  void pythonLayerInspectApiUnderReview() throws Exception {
    server.createContext("/v1/chat/completions", e -> {
      try {
        int n = calls.incrementAndGet();
        if (n == 2) secondPayload = new String(
          e.getRequestBody().readAllBytes(),
          StandardCharsets.UTF_8
        );
        ObjectNode m = Json.obj().put("role", "assistant");
        if (n == 1) {
          m.put("content", "");
          m.set("tool_calls", Json.arr().add(tool("python_inspect_api", "{}")));
        } else m.put("content", "done");
        reply(e, Json.obj().set("choices", Json.arr().add(Json.obj().set("message", m))));
      } catch (Exception ex) {
        e.close();
      }
    });
    var task = CompletableFuture.supplyAsync(() -> {
      try {
        return engine.assistant.ask(input().put("pythonTools", true), true);
      } catch (Exception ex) {
        throw new CompletionException(ex);
      }
    });
    for (
      int i = 0;
      i < 200 && engine.assistant.review().path("waiting").asBoolean() == false;
      i++
    ) Thread.sleep(20);
    engine.assistant.approve(Json.text(engine.assistant.review(), "id"), true);
    for (int i = 0; i < 200 && calls.get() < 1; i++) Thread.sleep(20);
    for (
      int i = 0;
      i < 200 && !engine.assistant.review().path("waiting").asBoolean();
      i++
    ) Thread.sleep(20);
    String second = engine.assistant.review().path("payload").toString();
    assertTrue(second.contains("python-local-api-inspection-v1"));
    assertFalse(second.contains("do-not-disclose"));
    engine.assistant.approve(Json.text(engine.assistant.review(), "id"), true);
    JsonNode out = task.get(5, TimeUnit.SECONDS);
    assertEquals("done", Json.text(out, "answer"));
    assertEquals("python", Json.text(out, "agentLayer"));
    assertTrue(engine.runs.isEmpty());
  }

  @Test
  void pythonLayerAnalyzesReviewedSourceOnly() throws Exception {
    server.createContext("/v1/chat/completions", e -> {
      try {
        int n = calls.incrementAndGet();
        if (n == 2) secondPayload = new String(
          e.getRequestBody().readAllBytes(),
          StandardCharsets.UTF_8
        );
        ObjectNode m = Json.obj().put("role", "assistant");
        if (n == 1) {
          m.put("content", "");
          m.set("tool_calls", Json.arr().add(tool("analyze_source", "{}")));
        } else m.put("content", "routes explained");
        reply(e, Json.obj().set("choices", Json.arr().add(Json.obj().set("message", m))));
      } catch (Exception ex) {
        e.close();
      }
    });
    String snippet = "@app.get(\"/items\")\ndef items():\n    return []\n";
    JsonNode out = engine.assistant.ask(input().put("reviewedSource", snippet));
    assertEquals("routes explained", Json.text(out, "answer"));
    JsonNode result = out.path("steps").get(0).path("result");
    assertEquals("python-static-source-v1", Json.text(result, "engine"));
    assertEquals("/items", result.at("/routes/0/path").asText());
    assertTrue(secondPayload.contains("/items"));
    calls.set(0);
    JsonNode empty = engine.assistant.ask(input());
    assertTrue(
      empty.path("steps").get(0).path("result").toString().contains("No reviewed source snippet")
    );
    assertTrue(engine.runs.isEmpty());
  }

  @Test
  void unifiedMixedProjectEvidenceAndReviewedModelContinuation() throws Exception {
    var files = Json.arr()
      .add(
        Json.obj()
          .put("name", "api.py")
          .put("text", "@app.get(\"/items\")\ndef items(): return []\n")
      )
      .add(
        Json.obj()
          .put("name", "Orders.java")
          .put(
            "text",
            "import org.springframework.web.bind.annotation.RestController;import org.springframework.web.bind.annotation.GetMapping;@RestController class Orders{@GetMapping(\"/orders\") public String orders(){return \"ok\";}}"
          )
      );
    var report = (ObjectNode) PythonSource.analyzeTree(files);
    report.set(
      "selectionCoverage",
      Json.obj()
        .put("reviewed", true)
        .set(
          "omitted",
          Json.arr().add(Json.obj().put("name", "large.py").put("reason", "file-over64KiB"))
        )
    );
    var local = PythonAgent.investigateReport(report.toString());
    assertEquals("python-reviewed-project-investigation-v1", local.path("engine").asText());
    assertEquals(2, local.path("routes").size());
    assertEquals("Orders.java", local.at("/routes/1/file").asText());
    assertEquals("/orders", local.at("/routes/1/path").asText());
    assertTrue(local.at("/routes/1/testDraft/placeholder").asBoolean());
    assertFalse(local.at("/routes/1/testDraft/executed").asBoolean());
    assertEquals("file-over64KiB", local.at("/selectionCoverage/omitted/0/reason").asText());
    assertEquals(0, calls.get());
    server.createContext("/v1/chat/completions", e -> {
      try {
        int n = calls.incrementAndGet();
        ObjectNode m = Json.obj().put("role", "assistant");
        if (n == 1) {
          m.put("content", "");
          m.set("tool_calls", Json.arr().add(tool("inspect_project", "{}")));
        } else m.put("content", "project evidence explained");
        reply(e, Json.obj().set("choices", Json.arr().add(Json.obj().set("message", m))));
      } catch (Exception ex) {
        e.close();
      }
    });
    var task = CompletableFuture.supplyAsync(() -> {
      try {
        return engine.assistant.ask(
          input().put("task", "project").put("reviewedSourceTree", report.toString()),
          true
        );
      } catch (Exception ex) {
        throw new CompletionException(ex);
      }
    });
    for (
      int i = 0;
      i < 200 && !engine.assistant.review().path("waiting").asBoolean();
      i++
    ) Thread.sleep(20);
    assertEquals(0, calls.get());
    engine.assistant.approve(Json.text(engine.assistant.review(), "id"), true);
    for (int i = 0; i < 200 && calls.get() < 1; i++) Thread.sleep(20);
    for (
      int i = 0;
      i < 200 && !engine.assistant.review().path("waiting").asBoolean();
      i++
    ) Thread.sleep(20);
    assertEquals(1, calls.get());
    String second = engine.assistant.review().path("payload").toString();
    assertTrue(second.contains("python-reviewed-project-investigation-v1"));
    assertTrue(second.contains("Orders.java"));
    assertTrue(second.contains("file-over64KiB"));
    assertFalse(second.contains("do-not-disclose"));
    engine.assistant.approve(Json.text(engine.assistant.review(), "id"), false);
    assertThrows(Exception.class, () -> task.get(5, TimeUnit.SECONDS));
    assertEquals(1, calls.get());
    assertTrue(engine.runs.isEmpty());
    assertFalse(Files.exists(temp.resolve("workspace-v3.json")));
    assertThrows(Exception.class, () -> PythonAgent.investigateReport("{\"engine\":\"unbound\"}"));
    assertThrows(Exception.class, () -> PythonAgent.investigateReport("x".repeat(65537)));
  }

  @Test
  void projectTaskNeedsExplicitSourceAndPythonLayer() throws Exception {
    assertThrows(Exception.class, () -> engine.assistant.ask(input().put("task", "project")));
    assertThrows(Exception.class, () ->
      engine.assistant.ask(
        input().put("task", "project").put("reviewedSourceTree", "{}").put("agentLayer", "java")
      )
    );
    assertEquals(0, calls.get());
  }
}
