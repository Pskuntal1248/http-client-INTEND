package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import io.grpc.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;

class GrpcMetadataTest {

  @org.junit.jupiter.api.io.TempDir
  Path temp;

  @Test
  void optInActualHeadersTrailersDefaultOffAndPrivateError() throws Exception {
    var server = GrpcSessionFixture.server(0);
    try (Engine e = new Engine(new Store(temp))) {
      var helper = new GrpcSessionTest();
      var env = Json.empty().path("environments").get(0);
      ((ArrayNode) env.path("values")).add(Json.pair("VALUE", "test"));
      var r = helper.request("Unary", server.getPort());
      var no = helper.await(e, e.start(r, env)).snapshot();
      assertEquals(0, no.path("headers").size());
      assertFalse(no.has("grpcTrailers"));
      var config = (ObjectNode) Json.M.readTree(Json.text(r, "body"));
      config.put("captureMetadata", true);
      r.put("body", config.toString());
      var yes = helper.await(e, e.start(r, env)).snapshot();
      assertTrue(yes.path("grpcMetadataCaptured").asBoolean());
      assertFalse(yes.path("grpcMetadataLimited").asBoolean());
      assertEquals(2, yes.path("headers").size());
      assertEquals(2, yes.path("grpcTrailers").size());
      assertTrue(yes.path("headers").toString().contains("AP9B"));
      assertTrue(yes.path("grpcTrailers").toString().contains("AAEC"));
      assertFalse(yes.path("grpcTrailers").toString().contains("grpc-status"));
      config.put("method", "Fail");
      r.put("body", config.toString());
      var fail = helper.await(e, e.start(r, env)).snapshot();
      assertEquals("error", Json.text(fail, "state"));
      assertTrue(fail.path("grpcMetadataCaptured").asBoolean());
      assertFalse(fail.toString().contains("fixture private server message"));
      assertTrue(fail.path("grpcTrailers").toString().contains("private-trailer"));
      config.put("captureMetadata", "yes");
      r.put("body", config.toString());
      assertTrue(
        Json.text(helper.await(e, e.start(r, env)).snapshot(), "error").contains("captureMetadata")
      );
    } finally {
      server.shutdownNow();
    }
  }

  @Test
  void sharedBoundsDuplicateBinaryAndOmission() {
    try (Engine e = new Engine(new Store(temp))) {
      var request = Json.obj()
        .put("id", "fixture")
        .put("name", "fixture")
        .put("method", "GET")
        .put("protocol", "grpc");
      var run = e.new Run(request);
      var session = new GrpcSession(e, run);
      var headers = new Metadata();
      headers.put(Metadata.Key.of("grpc-private", Metadata.ASCII_STRING_MARSHALLER), "omit");
      for (int i = 0; i < 60; i++) headers.put(
        Metadata.Key.of("fixture-bin", Metadata.BINARY_BYTE_MARSHALLER),
        new byte[] { (byte) i }
      );
      session.captureMetadata(headers, "headers");
      session.captureMetadata(headers, "grpcTrailers");
      assertEquals(60, run.snapshot().path("headers").size());
      assertEquals(40, run.snapshot().path("grpcTrailers").size());
      assertTrue(run.snapshot().path("grpcMetadataLimited").asBoolean());
      assertFalse(run.snapshot().toString().contains("grpc-private"));
      var r2 = e.new Run(request);
      var s2 = new GrpcSession(e, r2);
      var huge = new Metadata();
      huge.put(Metadata.Key.of("large", Metadata.ASCII_STRING_MARSHALLER), "x".repeat(65536));
      s2.captureMetadata(huge, "headers");
      assertEquals(0, r2.snapshot().path("headers").size());
      assertTrue(r2.snapshot().path("grpcMetadataLimited").asBoolean());
    }
  }
}
