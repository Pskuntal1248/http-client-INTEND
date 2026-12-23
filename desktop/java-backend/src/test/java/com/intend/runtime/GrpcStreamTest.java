package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.google.protobuf.*;
import io.grpc.*;
import io.grpc.protobuf.*;
import io.grpc.stub.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class GrpcStreamTest {

  @TempDir
  Path temp;

  @Test
  void realStreamCompletionBoundsAndErrorDiscard() throws Exception {
    String descriptor = GrpcInspectorTest.descriptor();
    var input = GrpcInspector.schema(descriptor)
      .methods()
      .get("fixture.Echo/Stream")
      .getInputType();
    var method = io.grpc.MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
      .setType(io.grpc.MethodDescriptor.MethodType.SERVER_STREAMING)
      .setFullMethodName("fixture.Echo/Stream")
      .setRequestMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(input)))
      .setResponseMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(input)))
      .build();
    var count = new AtomicInteger(3);
    var error = new AtomicBoolean();
    var calls = new AtomicInteger();
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(0)
      .addService(
        ServerServiceDefinition.builder("fixture.Echo")
          .addMethod(
            method,
            ServerCalls.asyncServerStreamingCall(
              (DynamicMessage r, StreamObserver<DynamicMessage> o) -> {
                calls.incrementAndGet();
                for (int n = 0; n < count.get(); n++) o.onNext(r);
                if (error.get()) o.onError(
                  Status.INTERNAL.withDescription("private-server-description").asRuntimeException()
                );
                else o.onCompleted();
              }
            )
          )
          .build()
      )
      .build()
      .start();
    try (var e = new Engine(new Store(temp))) {
      var args = Json.obj()
        .put("descriptor", descriptor)
        .put("endpoint", "http://127.0.0.1:" + server.getPort())
        .put("method", "fixture.Echo/Stream")
        .put("message", "{\"text\":\"雪\"}");
      var review = e.grpc.prepare(args);
      assertTrue(review.path("serverStreaming").asBoolean());
      assertEquals(0, calls.get());
      var result = e.grpc.send(Json.obj().put("id", Json.text(review, "id")).put("approved", true));
      assertEquals("completed", result.path("state").asText());
      assertEquals(3, result.path("messages").size());
      assertTrue(result.path("messages").get(0).asText().contains("雪"));
      count.set(101);
      review = e.grpc.prepare(args);
      String id = Json.text(review, "id");
      assertTrue(
        assertThrows(Exception.class, () ->
          e.grpc.send(Json.obj().put("id", id).put("approved", true))
        )
          .getMessage()
          .contains("100messages")
      );
      count.set(1);
      error.set(true);
      review = e.grpc.prepare(args);
      result = e.grpc.send(Json.obj().put("id", Json.text(review, "id")).put("approved", true));
      assertEquals("grpc-error", result.path("state").asText());
      assertFalse(result.has("messages"));
      assertFalse(result.toString().contains("private-server-description"));
      assertEquals(3, calls.get());
      count.set(0);
      error.set(false);
      review = e.grpc.prepare(args);
      result = e.grpc.send(Json.obj().put("id", Json.text(review, "id")).put("approved", true));
      assertEquals(0, result.path("messageCount").asInt());
      assertEquals("completed", result.path("state").asText());
    } finally {
      server.shutdownNow();
      server.awaitTermination();
    }
  }
}
