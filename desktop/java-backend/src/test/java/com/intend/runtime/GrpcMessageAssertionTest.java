package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import io.grpc.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;

class GrpcMessageAssertionTest {

  @org.junit.jupiter.api.io.TempDir
  Path temp;

  static ObjectNode a(String op, String expected) {
    return Json.obj().put("target", "grpcMessages").put("operator", op).put("expected", expected);
  }

  @Test
  void actualServerAndBidiOrderedAndSchema() throws Exception {
    var server = GrpcSessionFixture.server(0);
    try (Engine e = new Engine(new Store(temp))) {
      var helper = new GrpcSessionTest();
      var env = Json.empty().path("environments").get(0);
      ((ArrayNode) env.path("values")).add(Json.pair("VALUE", "test"));
      for (String method : new String[] { "Stream", "Bidi" }) {
        var r = helper.request(method, server.getPort());
        var config = (ObjectNode) Json.M.readTree(Json.text(r, "body"));
        config.set(
          "message",
          method.equals("Bidi")
            ? Json.arr().add(Json.obj().put("text", "first")).add(Json.obj().put("text", "second"))
            : Json.obj().put("text", "first")
        );
        r.put("body", config.toString());
        r.set(
          "assertions",
          Json.arr()
            .add(
              a(
                "equals",
                method.equals("Bidi")
                  ? "[{\"text\":\"first\"},{\"text\":\"second\"}]"
                  : "[{\"text\":\"first\"},{\"text\":\"first\"}]"
              )
            )
            .add(
              a(
                "schema",
                "{\"type\":\"array\",\"minItems\":2,\"maxItems\":2,\"items\":{\"type\":\"object\",\"required\":[\"text\"]}}"
              )
            )
            .add(a("equals", "[]"))
        );
        var result = helper.await(e, e.start(r, env)).snapshot();
        assertEquals("complete", Json.text(result, "state"));
        assertTrue(result.path("tests").get(0).path("passed").asBoolean(), result.toString());
        assertTrue(result.path("tests").get(1).path("passed").asBoolean());
        assertFalse(result.path("tests").get(2).path("passed").asBoolean());
      }
    } finally {
      server.shutdownNow();
    }
  }

  @Test
  void emptyOrderPartialAndUnsupported() {
    var snapshot = Json.obj();
    snapshot.set("events", Json.arr());
    assertTrue(
      GrpcSession.evaluate(
        Json.arr().add(a("equals", "[]")),
        Status.OK,
        "",
        1,
        true,
        true,
        snapshot
      )
        .get(0)
        .path("passed")
        .asBoolean()
    );
    snapshot.set("events", Json.arr().add("{\"n\":1}").add("{\"n\":2}"));
    assertFalse(
      GrpcSession.evaluate(
        Json.arr().add(a("equals", "[{\"n\":2},{\"n\":1}]")),
        Status.OK,
        "",
        1,
        true,
        true,
        snapshot
      )
        .get(0)
        .path("passed")
        .asBoolean()
    );
    for (var result : new com.fasterxml.jackson.databind.JsonNode[] {
      GrpcSession.evaluate(
        Json.arr().add(a("equals", "[]")),
        Status.OK,
        "",
        1,
        true,
        false,
        snapshot
      ),
      GrpcSession.evaluate(
        Json.arr().add(a("equals", "[]")),
        Status.PERMISSION_DENIED,
        "",
        1,
        true,
        true,
        snapshot
      ),
      GrpcSession.evaluate(
        Json.arr().add(a("contains", "[]")),
        Status.OK,
        "",
        1,
        true,
        true,
        snapshot
      ),
      GrpcSession.evaluate(
        Json.arr().add(a("equals", "{}")),
        Status.OK,
        "",
        1,
        true,
        true,
        snapshot
      ),
      GrpcSession.evaluate(
        Json.arr().add(a("equals", "[]")),
        Status.OK,
        "",
        1,
        false,
        true,
        snapshot
      ),
    })
      assertEquals("incomplete", result.get(0).path("assertionResult").path("state").asText());
  }
}
