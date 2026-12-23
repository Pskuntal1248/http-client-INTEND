package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import io.grpc.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;

class GrpcMetadataAssertionTest {

  @org.junit.jupiter.api.io.TempDir
  Path temp;

  static ObjectNode a(String target, String op, String value) {
    return Json.obj().put("target", target).put("operator", op).put("expected", value);
  }

  @Test
  void actualOKErrorAndOptout() throws Exception {
    var server = GrpcSessionFixture.server(0);
    try (Engine e = new Engine(new Store(temp))) {
      var helper = new GrpcSessionTest();
      var env = Json.empty().path("environments").get(0);
      ((ArrayNode) env.path("values")).add(Json.pair("VALUE", "test"));
      for (String method : new String[] { "Unary", "Fail" }) {
        var r = helper.request(method, server.getPort());
        var config = (ObjectNode) Json.M.readTree(Json.text(r, "body"));
        config.put("captureMetadata", true);
        r.put("body", config.toString());
        r.set(
          "assertions",
          Json.arr()
            .add(a("grpcTrailer:fixture-trailer-bin", "equals", "AAEC"))
            .add(a("grpcTrailer:fixture-trailer", "contains", "private"))
            .add(a("grpcTrailer:missing", "exists", ""))
            .add(a("grpcTrailer:fixture-trailer", "equals", "wrong"))
        );
        var yes = helper.await(e, e.start(r, env)).snapshot();
        assertTrue(yes.path("tests").get(0).path("passed").asBoolean(), yes.toString());
        assertTrue(yes.path("tests").get(1).path("passed").asBoolean());
        assertFalse(yes.path("tests").get(2).path("passed").asBoolean());
        assertFalse(yes.path("tests").get(3).path("passed").asBoolean());
        config.put("captureMetadata", false);
        r.put("body", config.toString());
        var no = helper.await(e, e.start(r, env)).snapshot();
        assertEquals(
          "incomplete",
          no.path("tests").get(0).path("assertionResult").path("state").asText()
        );
      }
    } finally {
      server.shutdownNow();
    }
  }

  @Test
  void limitsAndInvalidNamesIncompleteEmptyExistsAndFirstValue() {
    var snapshot = Json.obj().put("grpcMetadataCaptured", true);
    snapshot.set(
      "headers",
      Json.arr()
        .add(Json.pair("empty", ""))
        .add(Json.pair("duplicate", "first"))
        .add(Json.pair("duplicate", "second"))
    );
    snapshot.set("grpcTrailers", Json.arr());
    var pass = GrpcSession.evaluate(
      Json.arr()
        .add(a("grpcHeader:empty", "exists", ""))
        .add(a("grpcHeader:duplicate", "equals", "first")),
      Status.OK,
      "",
      1,
      true,
      true,
      snapshot
    );
    assertTrue(pass.get(0).path("passed").asBoolean());
    assertTrue(pass.get(1).path("passed").asBoolean());
    snapshot.put("grpcMetadataLimited", true);
    var limited = GrpcSession.evaluate(
      Json.arr().add(a("grpcHeader:empty", "exists", "")),
      Status.OK,
      "",
      1,
      true,
      true,
      snapshot
    );
    assertEquals("incomplete", limited.get(0).path("assertionResult").path("state").asText());
    for (String key : new String[] { "grpcHeader:Upper", "grpcTrailer:grpc-status", "grpcHeader:" })
      assertEquals(
        "incomplete",
        GrpcSession.evaluate(
          Json.arr().add(a(key, "equals", "")),
          Status.OK,
          "",
          1,
          false,
          true,
          Json.obj()
        )
          .get(0)
          .path("assertionResult")
          .path("state")
          .asText()
      );
  }
}
