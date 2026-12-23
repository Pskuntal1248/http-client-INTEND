package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import io.grpc.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;

class GrpcStatusAssertionTest {

  @org.junit.jupiter.api.io.TempDir
  Path temp;

  static ObjectNode assertion(String operator, String expected) {
    return Json.obj()
      .put("target", "grpcStatus")
      .put("operator", operator)
      .put("expected", expected);
  }

  @Test
  void realOKErrorStreamAndCancel() throws Exception {
    var server = GrpcSessionFixture.server(0);
    try (Engine e = new Engine(new Store(temp))) {
      var helper = new GrpcSessionTest();
      var env = Json.empty().path("environments").get(0);
      ((ArrayNode) env.path("values")).add(Json.pair("VALUE", "test"));
      for (String method : new String[] { "Unary", "Stream", "Fail" }) {
        var r = helper.request(method, server.getPort());
        var rows = Json.arr()
          .add(assertion("equals", method.equals("Fail") ? "PERMISSION_DENIED" : "OK"))
          .add(assertion("equals", method.equals("Fail") ? "7" : "0"))
          .add(assertion("equals", "5"))
          .add(assertion("exists", ""))
          .add(
            Json.obj().put("target", "body").put("operator", "contains").put("expected", "test")
          );
        r.set("assertions", rows);
        var result = helper.await(e, e.start(r, env)).snapshot();
        assertEquals(method.equals("Fail") ? "error" : "complete", Json.text(result, "state"));
        assertTrue(result.path("tests").get(0).path("passed").asBoolean());
        assertTrue(result.path("tests").get(1).path("passed").asBoolean());
        assertFalse(result.path("tests").get(2).path("passed").asBoolean());
        assertTrue(result.path("tests").get(3).path("passed").asBoolean());
        assertEquals(
          !method.equals("Fail") && !method.equals("Stream"),
          result.path("tests").get(4).path("passed").asBoolean()
        );
      }
      var r = helper.request("Slow", server.getPort());
      r.set("assertions", Json.arr().add(assertion("equals", "CANCELLED")));
      String id = e.start(r, env);
      for (int i = 0; i < 200 && e.run(id).snapshot().path("events").isEmpty(); i++) Thread.sleep(
        10
      );
      e.run(id).cancel("Cancelled by user");
      assertFalse(e.run(id).snapshot().path("tests").get(0).path("passed").asBoolean());
      assertEquals(
        "incomplete",
        e.run(id).snapshot().path("tests").get(0).path("assertionResult").path("state").asText()
      );
    } finally {
      server.shutdownNow();
    }
  }

  @Test
  void unsupportedAndLocalFailureStayIncomplete() {
    for (var result : new com.fasterxml.jackson.databind.JsonNode[] {
      GrpcSession.evaluate(
        Json.arr().add(assertion("contains", "OK")),
        Status.OK,
        "",
        1,
        false,
        true
      ),
      GrpcSession.evaluate(
        Json.arr().add(assertion("equals", "CANCELLED")),
        Status.CANCELLED,
        "",
        1,
        true,
        false
      ),
      GrpcSession.evaluate(Json.arr().add(assertion("exists", "")), null, "", 1, false, true),
    }) {
      assertFalse(result.get(0).path("passed").asBoolean());
      assertEquals("incomplete", result.get(0).path("assertionResult").path("state").asText());
    }
  }
}
