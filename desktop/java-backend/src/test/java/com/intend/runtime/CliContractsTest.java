package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class CliContractsTest {

  @TempDir
  Path temp;

  String spec(String type) {
    return (
      "{\"openapi\":\"3.1.0\",\"paths\":{\"/fixture\":{\"get\":{\"responses\":{\"200\":{\"headers\":{\"X-Fixture\":{\"required\":true,\"schema\":{\"type\":\"string\"}}},\"content\":{\"application/json\":{\"schema\":{\"type\":\"" +
      type +
      "\"}}}}}}}}}"
    );
  }

  ObjectNode association(String id, String type) {
    return Json.obj()
      .put("requestId", id)
      .put("text", spec(type))
      .put("path", "/fixture")
      .put("method", "get");
  }

  int run(String[] extra, Runnable before, ByteArrayOutputStream out) throws Exception {
    try (
      var rt = new Runtime(temp);
      var source = new PipedInputStream();
      var pipe = new PipedOutputStream(source)
    ) {
      String[] args = new String[extra.length + 5];
      System.arraycopy(
        new String[] { "cli", "collection-run", "--collection", "Tests", "--contracts" },
        0,
        args,
        0,
        5
      );
      System.arraycopy(extra, 0, args, 5, extra.length);
      return Cli.run(
        rt,
        args,
        source,
        new PrintStream(out),
        new PrintStream(new CliScenarioTest.Approval(pipe, true, before))
      );
    }
  }

  @Test
  void actual200ContractViolationFailsAndMissingLaterAssociationRefusesBeforeTraffic() throws Exception {
    var f = new RuntimeTest();
    f.temp = temp;
    f.setup();
    java.util.concurrent.atomic.AtomicInteger hits =
      new java.util.concurrent.atomic.AtomicInteger();
    f.server.createContext("/contract", e -> {
      hits.incrementAndGet();
      e.getResponseHeaders().add("Content-Type", "application/json");
      e.getResponseHeaders().add("X-Fixture", "present");
      byte[] b = "{}".getBytes();
      e.sendResponseHeaders(200, b.length);
      e.getResponseBody().write(b);
      e.close();
    });
    try {
      var w = Json.empty();
      var r = f.req("/contract");
      r.set("assertions", Json.arr());
      ((ArrayNode) w.path("requests")).add(r);
      Store store = new Store(temp);
      store.save(w);
      ContractRecords.save(store, association(Json.text(r, "id"), "array"));
      var out = new ByteArrayOutputStream();
      assertEquals(2, run(new String[] {}, null, out));
      var report = Json.parse(out.toString());
      assertEquals("violated", report.at("/steps/0/contract/body").asText());
      assertEquals("passed", report.at("/steps/0/contract/headers").asText());
      assertEquals(1, hits.get());
      assertFalse(out.toString().contains("/fixture"));
      assertFalse(out.toString().contains("openapi"));
      ((ArrayNode) w.path("requests")).add(r.deepCopy().put("id", "missing"));
      store.save(w);
      assertThrows(Exception.class, () -> run(new String[] {}, null, new ByteArrayOutputStream()));
      assertEquals(1, hits.get());
    } finally {
      f.cleanup();
    }
  }

  @Test
  void passAndStaleContractRejectWithoutAdditionalSend() throws Exception {
    var f = new RuntimeTest();
    f.temp = temp;
    f.setup();
    java.util.concurrent.atomic.AtomicInteger hits =
      new java.util.concurrent.atomic.AtomicInteger();
    f.server.createContext("/contract", e -> {
      hits.incrementAndGet();
      e.getResponseHeaders().add("Content-Type", "application/json");
      e.getResponseHeaders().add("X-Fixture", "present");
      byte[] b = "{}".getBytes();
      e.sendResponseHeaders(200, b.length);
      e.getResponseBody().write(b);
      e.close();
    });
    try {
      var w = Json.empty();
      var r = f.req("/contract");
      ((ArrayNode) w.path("requests")).add(r);
      Store store = new Store(temp);
      store.save(w);
      ContractRecords.save(store, association(Json.text(r, "id"), "object"));
      var out = new ByteArrayOutputStream();
      assertEquals(0, run(new String[] { "--format", "junit" }, null, out));
      assertTrue(out.toString().contains("failures=\"0\""));
      assertThrows(Exception.class, () ->
        run(
          new String[] {},
          () -> {
            try {
              ContractRecords.save(store, association(Json.text(r, "id"), "array"));
            } catch (Exception e) {
              throw new RuntimeException(e);
            }
          },
          new ByteArrayOutputStream()
        )
      );
      assertEquals(1, hits.get());
    } finally {
      f.cleanup();
    }
  }

  @Test
  void unsupportedSchemasAndIncompleteTransportCannotPass() throws Exception {
    var a = association("r", "object");
    a.put(
      "text",
      spec("object").replace("\"type\":\"object\"", "\"type\":\"object\",\"unknownKeyword\":true")
    );
    var run = Json.obj().put("state", "complete").put("status", 200).put("body", "{}");
    run.set(
      "headers",
      Json.arr()
        .add(Json.pair("Content-Type", "application/json"))
        .add(Json.pair("X-Fixture", "present"))
    );
    assertEquals("incomplete", Json.text(CliContracts.check(a, run), "state"));
    run.put("state", "error");
    assertNotEquals(
      "passed",
      Json.text(CliContracts.check(association("r", "object"), run), "state")
    );
  }
}
