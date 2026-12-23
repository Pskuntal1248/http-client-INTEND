package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import com.google.protobuf.*;
import io.grpc.*;
import io.grpc.protobuf.*;
import io.grpc.stub.*;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.*;

class GrpcBinaryMetadataTest {

  @org.junit.jupiter.api.io.TempDir
  Path temp;

  @Test
  void strictBase64Bounds() {
    assertArrayEquals(new byte[] { 0, (byte) 255, 65 }, GrpcSession.binaryMetadata("AP9B"));
    assertArrayEquals(new byte[] { 65 }, GrpcSession.binaryMetadata("QQ"));
    assertArrayEquals(new byte[] { 65 }, GrpcSession.binaryMetadata("QQ=="));
    assertArrayEquals(new byte[0], GrpcSession.binaryMetadata(""));
    for (String bad : List.of("QQ=", "Q Q==", "QQ\n", "__8=", "QR==", "???", "A", "="))
      assertThrows(Exception.class, () -> GrpcSession.binaryMetadata(bad), bad);
    assertThrows(Exception.class, () ->
      GrpcSession.binaryMetadata(Base64.getEncoder().encodeToString(new byte[65537]))
    );
  }

  @Test
  void actualBinaryAsciiDuplicatesSecretAndInvalidNoCalls() throws Exception {
    var schema = GrpcInspector.schema(GrpcSessionFixture.descriptor());
    var type = schema.methods().get("fixture.Echo/Unary").getInputType();
    var d = DynamicMessage.getDefaultInstance(type);
    var method = io.grpc.MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
      .setType(io.grpc.MethodDescriptor.MethodType.UNARY)
      .setFullMethodName("fixture.Echo/Unary")
      .setRequestMarshaller(ProtoUtils.marshaller(d))
      .setResponseMarshaller(ProtoUtils.marshaller(d))
      .build();
    var calls = new java.util.concurrent.atomic.AtomicInteger();
    var values = new ArrayList<byte[]>();
    var service = ServerServiceDefinition.builder("fixture.Echo")
      .addMethod(
        method,
        ServerCalls.asyncUnaryCall((DynamicMessage r, StreamObserver<DynamicMessage> o) -> {
          o.onNext(r);
          o.onCompleted();
        })
      )
      .build();
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(0)
      .addService(
        ServerInterceptors.intercept(
          service,
          new ServerInterceptor() {
            public <Q, S> ServerCall.Listener<Q> interceptCall(
              ServerCall<Q, S> c,
              Metadata h,
              ServerCallHandler<Q, S> next
            ) {
              calls.incrementAndGet();
              for (byte[] b : h.getAll(
                Metadata.Key.of("fixture-bin", Metadata.BINARY_BYTE_MARSHALLER)
              ))
                values.add(b);
              assertEquals(
                "plain",
                h.get(Metadata.Key.of("fixture-ascii", Metadata.ASCII_STRING_MARSHALLER))
              );
              return next.startCall(c, h);
            }
          }
        )
      )
      .build()
      .start();
    try (Engine e = new Engine(new Store(temp))) {
      var helper = new GrpcSessionTest();
      var r = helper.request("Unary", server.getPort());
      var headers = Json.arr()
        .add(Json.pair("Fixture-Bin", "AP9B"))
        .add(Json.pair("fixture-bin", "").put("secret", true))
        .add(Json.pair("fixture-ascii", "plain"));
      r.set("headers", headers);
      e.secrets.put("request:grpc:header:fixture-bin", "AAECAw==");
      var env = Json.empty().path("environments").get(0);
      ((ArrayNode) env.path("values")).add(Json.pair("VALUE", "value"));
      var actual = helper.await(e, e.start(r, env)).snapshot();
      assertEquals("complete", Json.text(actual, "state"), actual.toString());
      assertEquals(1, calls.get());
      assertArrayEquals(new byte[] { 0, (byte) 255, 65 }, values.get(0));
      assertArrayEquals(new byte[] { 0, 1, 2, 3 }, values.get(1));
      headers.removeAll().add(Json.pair("fixture-bin", "QR=="));
      assertEquals("error", Json.text(helper.await(e, e.start(r, env)).snapshot(), "state"));
      assertEquals(1, calls.get());
      headers
        .removeAll()
        .add(Json.pair("fixture-bin", Base64.getEncoder().encodeToString(new byte[40000])))
        .add(Json.pair("other-bin", Base64.getEncoder().encodeToString(new byte[40000])));
      assertEquals("error", Json.text(helper.await(e, e.start(r, env)).snapshot(), "state"));
      assertEquals(1, calls.get());
    } finally {
      server.shutdownNow();
    }
  }
}
