package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.google.protobuf.*;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.*;

class GrpcSessionTest {

  @org.junit.jupiter.api.io.TempDir
  Path temp;

  com.fasterxml.jackson.databind.node.ObjectNode request(String method, int port) throws Exception {
    var r = Json.obj()
      .put("id", "grpc")
      .put("name", "Fixture")
      .put("collection", "Fixture")
      .put("protocol", "grpc")
      .put("method", "GET")
      .put("url", "grpc://127.0.0.1:" + port)
      .put(
        "body",
        Json.M.writeValueAsString(
          Json.obj()
            .put("descriptorSet", GrpcSessionFixture.descriptor())
            .put("service", "fixture.Echo")
            .put("method", method)
            .set("message", Json.obj().put("text", "雪{{VALUE}}"))
        )
      )
      .put("variables", "{}")
      .put("notes", "");
    r.set("auth", Json.obj().put("kind", "none").put("username", "").put("secret", ""));
    for (String k : List.of("headers", "params", "assertions", "captures")) r.set(k, Json.arr());
    return r;
  }

  Engine.Run await(Engine e, String id) throws Exception {
    var r = e.run(id);
    for (int i = 0; i < 500 && r.active(); i++) Thread.sleep(10);
    assertFalse(r.active(), r.snapshot().toString());
    return r;
  }

  @Test
  void actualUnaryStreamErrorAndCancel() throws Exception {
    var server = GrpcSessionFixture.server(0);
    try (Engine e = new Engine(new Store(temp))) {
      var env = Json.obj().put("id", "fixture");
      env.set("values", Json.arr().add(Json.pair("VALUE", " dynamic")));
      var unary = await(e, e.start(request("Unary", server.getPort()), env));
      assertEquals("complete", unary.snapshot().path("state").asText());
      assertTrue(unary.snapshot().path("body").asText().contains("雪 dynamic"));
      assertEquals(200, unary.snapshot().path("status").asInt());
      var stream = await(e, e.start(request("Stream", server.getPort()), env));
      assertEquals(2, stream.snapshot().path("events").size());
      var error = await(e, e.start(request("Fail", server.getPort()), env));
      assertTrue(error.snapshot().path("error").asText().contains("PERMISSION_DENIED"));
      assertFalse(error.snapshot().toString().contains("private server message"));
      String id = e.start(request("Slow", server.getPort()), env);
      for (int i = 0; i < 200 && e.run(id).snapshot().path("events").isEmpty(); i++) Thread.sleep(
        10
      );
      e.run(id).cancel("Cancelled by user");
      assertEquals("cancelled", e.run(id).snapshot().path("state").asText());
    } finally {
      server.shutdownNow();
    }
  }

  @Test
  void descriptorMissingDuplicateAndUnresolvedImports() throws Exception {
    assertThrows(IllegalArgumentException.class, () ->
      GrpcSession.descriptors(DescriptorProtos.FileDescriptorSet.getDefaultInstance())
    );
    var f = GrpcSessionFixture.file();
    assertThrows(IllegalArgumentException.class, () ->
      GrpcSession.descriptors(
        DescriptorProtos.FileDescriptorSet.newBuilder().addFile(f).addFile(f).build()
      )
    );
    assertThrows(IllegalArgumentException.class, () ->
      GrpcSession.descriptors(
        DescriptorProtos.FileDescriptorSet.newBuilder()
          .addFile(f.toBuilder().addDependency("missing.proto"))
          .build()
      )
    );
  }

  @Test
  void malformedConfigNoNetwork() throws Exception {
    try (Engine e = new Engine(new Store(temp))) {
      var r = request("Unary", 1);
      r.put("body", "{\"descriptorSet\":\"??\",\"service\":\"x\",\"method\":\"x\",\"message\":{}}");
      var env = Json.obj();
      env.set("values", Json.arr());
      var result = await(e, e.start(r, env));
      assertTrue(result.snapshot().path("error").asText().contains("descriptorSet"));
    }
  }

  @Test
  void savedRequestClientBidiBatchesActualTransportAndPersistence() throws Exception {
    var server = GrpcSessionFixture.server(0);
    try (Engine e = new Engine(new Store(temp))) {
      var env = Json.obj().put("id", "local");
      env.set("values", Json.arr().add(Json.pair("VALUE", " expanded")));
      for (String method : List.of("Client", "Bidi")) {
        var r = request(method, server.getPort());
        var config = (com.fasterxml.jackson.databind.node.ObjectNode) Json.M.readTree(
          Json.text(r, "body")
        );
        config.set(
          "message",
          Json.arr()
            .add(Json.obj().put("text", "one{{VALUE}}雪"))
            .add(Json.obj().put("text", "two"))
        );
        r.put("body", config.toString());
        var result = await(e, e.start(r, env)).snapshot();
        assertEquals("complete", Json.text(result, "state"));
        if (method.equals("Client")) assertTrue(Json.text(result, "body").contains("two"));
        else {
          assertEquals(2, result.path("events").size());
          assertTrue(result.path("events").get(0).asText().contains("one expanded雪"));
        }
        var w = Json.empty();
        ((com.fasterxml.jackson.databind.node.ArrayNode) w.path("requests")).add(r);
        e.store.save(w);
        assertEquals(
          Json.text(r, "body"),
          Json.text(e.store.load().path("requests").get(0), "body")
        );
      }
    } finally {
      server.shutdownNow();
    }
  }

  @Test
  void savedBatchInvalidInputAndOversizeNeverConnect() throws Exception {
    try (Engine e = new Engine(new Store(temp))) {
      var env = Json.empty().path("environments").get(0);
      for (String payload : List.of(
        "[]",
        "[1]",
        "{}",
        "[" + String.join(",", Collections.nCopies(101, "{}")) + "]"
      )) {
        var r = request("Client", 1);
        var config = (com.fasterxml.jackson.databind.node.ObjectNode) Json.M.readTree(
          Json.text(r, "body")
        );
        config.set("message", Json.M.readTree(payload));
        r.put("body", config.toString());
        var result = await(e, e.start(r, env)).snapshot();
        assertEquals("error", Json.text(result, "state"));
        assertEquals(0, result.path("status").asInt());
      }
    }
  }

  @Test
  void interactiveBidiAndClientManualMessagesHalfCloseAndCancel() throws Exception {
    var server = GrpcSessionFixture.server(0);
    try (Engine e = new Engine(new Store(temp))) {
      var env = Json.empty().path("environments").get(0);
      for (String method : List.of("Bidi", "Client")) {
        var r = request(method, server.getPort());
        var config = (com.fasterxml.jackson.databind.node.ObjectNode) Json.M.readTree(
          Json.text(r, "body")
        );
        config.put("interactive", true);
        config.set("message", Json.arr());
        r.put("body", config.toString());
        String id = e.start(r, env);
        var run = e.run(id);
        for (
          int i = 0;
          i < 300 && !Json.text(run.snapshot(), "grpcWriteState").equals("open") && run.active();
          i++
        ) Thread.sleep(10);
        assertEquals(
          "open",
          Json.text(run.snapshot(), "grpcWriteState"),
          run.snapshot().toString()
        );
        assertTrue(run.active());
        assertEquals(0, run.snapshot().path("events").size());
        assertThrows(Exception.class, () -> e.send(id, "{\"message\":{\"unknown\":1}}"));
        e.send(id, "{\"message\":{\"text\":\"first雪\"}}");
        if (method.equals("Bidi")) {
          for (int i = 0; i < 200 && run.snapshot().path("events").isEmpty(); i++) Thread.sleep(10);
          assertTrue(run.active());
          assertTrue(run.snapshot().path("events").get(0).asText().contains("first雪"));
        }
        e.send(id, "{\"message\":{\"text\":\"second\"}}");
        assertEquals(2, run.snapshot().path("grpcSentMessages").asInt());
        e.send(id, "{\"halfClose\":true}");
        assertThrows(Exception.class, () -> e.send(id, "{\"message\":{}}"));
        assertEquals("complete", Json.text(await(e, id).snapshot(), "state"));
        assertEquals("OK (0)", Json.text(run.snapshot(), "grpcStatus"));
        assertThrows(Exception.class, () -> e.send(id, "{\"halfClose\":true}"));
      }
    } finally {
      server.shutdownNow();
    }
  }

  @Test
  void interactiveBoundsCancelAndModeRefusal() throws Exception {
    var server = GrpcSessionFixture.server(0);
    try (Engine e = new Engine(new Store(temp))) {
      var env = Json.empty().path("environments").get(0);
      var r = request("Bidi", server.getPort());
      var config = (com.fasterxml.jackson.databind.node.ObjectNode) Json.M.readTree(
        Json.text(r, "body")
      );
      config.put("interactive", true);
      var messages = Json.arr();
      for (int i = 0; i < 100; i++) messages.add(Json.obj().put("text", "x"));
      config.set("message", messages);
      r.put("body", config.toString());
      String id = e.start(r, env);
      var run = e.run(id);
      for (
        int i = 0;
        i < 300 && !Json.text(run.snapshot(), "grpcWriteState").equals("open") && run.active();
        i++
      ) Thread.sleep(10);
      assertEquals("open", Json.text(run.snapshot(), "grpcWriteState"));
      assertThrows(Exception.class, () -> e.send(id, "{\"message\":{\"text\":\"extra\"}}"));
      assertThrows(Exception.class, () -> e.send(id, "{\"halfClose\":true,\"message\":{}}"));
      assertThrows(Exception.class, () -> e.send(id, "{\"halfClose\":false}"));
      run.cancel("Cancelled by user");
      assertThrows(Exception.class, () -> e.send(id, "{\"message\":{}}"));
      assertEquals("cancelled", Json.text(run.snapshot(), "state"));
      config.put("method", "Unary");
      config.set("message", Json.obj());
      r.put("body", config.toString());
      assertTrue(
        Json.text(await(e, e.start(r, env)).snapshot(), "error").contains("Interactive mode")
      );
    } finally {
      server.shutdownNow();
    }
  }

  @Test
  void anyLocalRegistryUnaryBatchInteractiveAndUnknown() throws Exception {
    var server = GrpcSessionFixture.server(0);
    try (Engine e = new Engine(new Store(temp))) {
      var env = Json.empty().path("environments").get(0);
      var body = Json.obj().put("text", "outer");
      body.set(
        "details",
        Json.obj()
          .put("@type", "https://never-fetch.invalid/fixture.Message")
          .put("text", "embedded雪")
      );
      for (String method : List.of("Unary", "Client", "Bidi")) {
        var r = request(method, server.getPort());
        var config = (com.fasterxml.jackson.databind.node.ObjectNode) Json.M.readTree(
          Json.text(r, "body")
        );
        config.set("message", method.equals("Unary") ? body : Json.arr().add(body));
        r.put("body", config.toString());
        var result = await(e, e.start(r, env)).snapshot();
        assertEquals("complete", Json.text(result, "state"), result.toString());
        assertTrue(result.toString().contains("embedded雪"));
        assertTrue(result.toString().contains("never-fetch.invalid"));
      }
      var r = request("Bidi", server.getPort());
      var config = (com.fasterxml.jackson.databind.node.ObjectNode) Json.M.readTree(
        Json.text(r, "body")
      );
      config.put("interactive", true);
      config.set("message", Json.arr());
      r.put("body", config.toString());
      String id = e.start(r, env);
      var run = e.run(id);
      for (
        int i = 0;
        i < 300 && !Json.text(run.snapshot(), "grpcWriteState").equals("open") && run.active();
        i++
      ) Thread.sleep(10);
      e.send(id, Json.obj().set("message", body).toString());
      for (int i = 0; i < 200 && run.snapshot().path("events").isEmpty(); i++) Thread.sleep(10);
      assertTrue(run.snapshot().toString().contains("embedded雪"));
      ((com.fasterxml.jackson.databind.node.ObjectNode) body.path("details")).put(
        "@type",
        "https://never-fetch.invalid/unknown.Type"
      );
      assertThrows(Exception.class, () -> e.send(id, Json.obj().set("message", body).toString()));
      e.send(id, "{\"halfClose\":true}");
      assertEquals("complete", Json.text(await(e, id).snapshot(), "state"));
      config.put("interactive", false).put("method", "Unary");
      config.set("message", body);
      r.put("body", config.toString());
      assertEquals("error", Json.text(await(e, e.start(r, env)).snapshot(), "state"));
    } finally {
      server.shutdownNow();
    }
  }
}
