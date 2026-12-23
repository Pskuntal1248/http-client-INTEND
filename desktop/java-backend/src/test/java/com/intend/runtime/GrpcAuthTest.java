package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class GrpcAuthTest {

  @TempDir
  Path root;

  @Test
  void hiddenReviewChangedTokenMissingAndInvalidRefuse() throws Exception {
    try (var e = new Engine(new Store(root))) {
      var a = Json.obj()
        .put("descriptor", GrpcInspectorTest.descriptor())
        .put("endpoint", "http://127.0.0.1:9")
        .put("method", "fixture.Echo/Say")
        .put("message", "{}")
        .put("useBearer", true);
      assertThrows(Exception.class, () -> e.grpc.prepare(a));
      e.secrets.put("grpc:bearer", "fixture-private-token");
      var r = e.grpc.prepare(a);
      assertFalse(r.toString().contains("fixture-private-token"));
      assertTrue(Json.text(r, "credential").contains("Session bearer sent"));
      e.secrets.put("grpc:bearer", "changed");
      assertThrows(Exception.class, () ->
        e.grpc.send(Json.obj().put("id", Json.text(r, "id")).put("approved", true))
      );
      e.secrets.put("grpc:bearer", "bad\nheader");
      assertThrows(Exception.class, () -> e.grpc.prepare(a));
      assertFalse(e.grpc.busy.get());
    }
  }
}
