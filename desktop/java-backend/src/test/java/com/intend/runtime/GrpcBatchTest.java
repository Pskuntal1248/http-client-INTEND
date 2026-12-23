package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.google.protobuf.*;
import io.grpc.*;
import io.grpc.protobuf.*;
import io.grpc.stub.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class GrpcBatchTest {

  @TempDir
  Path temp;

  static String descriptor() {
    var m = DescriptorProtos.DescriptorProto.newBuilder()
      .setName("Text")
      .addField(
        DescriptorProtos.FieldDescriptorProto.newBuilder()
          .setName("text")
          .setNumber(1)
          .setType(DescriptorProtos.FieldDescriptorProto.Type.TYPE_STRING)
      );
    var s = DescriptorProtos.ServiceDescriptorProto.newBuilder().setName("Batch");
    for (String name : List.of("Client", "Bidi", "Fail", "Slow", "Overflow"))
      s.addMethod(
        DescriptorProtos.MethodDescriptorProto.newBuilder()
          .setName(name)
          .setInputType(".fixture.Text")
          .setOutputType(".fixture.Text")
          .setClientStreaming(true)
          .setServerStreaming(!name.equals("Client"))
      );
    return Base64.getEncoder().encodeToString(
      DescriptorProtos.FileDescriptorSet.newBuilder()
        .addFile(
          DescriptorProtos.FileDescriptorProto.newBuilder()
            .setName("batch.proto")
            .setPackage("fixture")
            .setSyntax("proto3")
            .addMessageType(m)
            .addService(s)
        )
        .build()
        .toByteArray()
    );
  }

  @Test
  void actualClientBidiBatchOrderReviewLimitsAndCancel() throws Exception {
    String descriptor = descriptor();
    var schema = GrpcInspector.schema(descriptor);
    var type = schema.methods().get("fixture.Batch/Client").getInputType();
    var d = DynamicMessage.getDefaultInstance(type);
    var service = ServerServiceDefinition.builder("fixture.Batch");
    AtomicInteger calls = new AtomicInteger();
    for (String name : List.of("Client", "Bidi", "Fail", "Slow", "Overflow")) {
      boolean bidi = !name.equals("Client");
      var method = io.grpc.MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
        .setType(
          bidi
            ? io.grpc.MethodDescriptor.MethodType.BIDI_STREAMING
            : io.grpc.MethodDescriptor.MethodType.CLIENT_STREAMING
        )
        .setFullMethodName("fixture.Batch/" + name)
        .setRequestMarshaller(ProtoUtils.marshaller(d))
        .setResponseMarshaller(ProtoUtils.marshaller(d))
        .build();
      ServerCalls.ClientStreamingMethod<DynamicMessage, DynamicMessage> handler = observer -> {
        calls.incrementAndGet();
        return new StreamObserver<>() {
          DynamicMessage last;

          public void onNext(DynamicMessage x) {
            last = x;
            if (name.equals("Bidi")) observer.onNext(x);
          }

          public void onError(Throwable e) {}

          public void onCompleted() {
            if (name.equals("Slow")) return;
            if (name.equals("Overflow")) {
              for (int i = 0; i < 101; i++) observer.onNext(last);
              observer.onCompleted();
              return;
            }
            if (name.equals("Fail")) {
              observer.onError(
                Status.PERMISSION_DENIED.withDescription("PRIVATE").asRuntimeException()
              );
              return;
            }
            if (name.equals("Client")) observer.onNext(last);
            observer.onCompleted();
          }
        };
      };
      if (bidi) service.addMethod(
        method,
        ServerCalls.<DynamicMessage, DynamicMessage>asyncBidiStreamingCall(observer ->
          handler.invoke(observer)
        )
      );
      else service.addMethod(method, ServerCalls.asyncClientStreamingCall(handler));
    }
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(0)
      .addService(service.build())
      .build()
      .start();
    try (var engine = new Engine(new Store(temp))) {
      var args = Json.obj()
        .put("descriptor", descriptor)
        .put("endpoint", "http://127.0.0.1:" + server.getPort())
        .put("method", "fixture.Batch/Client")
        .put("message", "[{\"text\":\"first\"},{\"text\":\"second\"}]");
      for (String name : List.of("Client", "Bidi")) {
        args.put("method", "fixture.Batch/" + name);
        int before = calls.get();
        var review = engine.grpc.prepare(args);
        assertEquals(before, calls.get());
        assertTrue(review.path("clientStreaming").asBoolean());
        var send = Json.obj().put("id", Json.text(review, "id")).put("approved", true);
        var result = engine.grpc.send(send);
        assertEquals("completed", Json.text(result, "state"));
        assertEquals(2, result.path("sentMessages").asInt());
        assertEquals(name.equals("Client") ? 1 : 2, result.path("messageCount").asInt());
        assertTrue(
          result
            .path("messages")
            .get(result.path("messageCount").asInt() - 1)
            .asText()
            .contains("second")
        );
        assertThrows(Exception.class, () -> engine.grpc.send(send));
      }
      args.put("method", "fixture.Batch/Fail");
      var denied = engine.grpc.prepare(args);
      var failed = engine.grpc.send(
        Json.obj().put("id", Json.text(denied, "id")).put("approved", true)
      );
      assertEquals("grpc-error", Json.text(failed, "state"));
      assertEquals("PERMISSION_DENIED", Json.text(failed, "status"));
      assertFalse(failed.toString().contains("PRIVATE"));
      args.put("method", "fixture.Batch/Overflow");
      var over = engine.grpc.prepare(args);
      assertThrows(Exception.class, () ->
        engine.grpc.send(Json.obj().put("id", Json.text(over, "id")).put("approved", true))
      );
      args.put("message", "[" + String.join(",", Collections.nCopies(101, "{}")) + "]");
      assertThrows(Exception.class, () -> engine.grpc.prepare(args));
      args.put("message", "{}");
      assertThrows(Exception.class, () -> engine.grpc.prepare(args));
      args.put("message", "[]");
      assertThrows(Exception.class, () -> engine.grpc.prepare(args));
      args.put("message", "[{\"unknown\":1}]");
      assertThrows(Exception.class, () -> engine.grpc.prepare(args));
      args.put("message", "[{\"text\":\"x\"}]").put("method", "fixture.Batch/Slow");
      var review = engine.grpc.prepare(args);
      var future = java.util.concurrent.CompletableFuture.supplyAsync(() -> {
        try {
          return engine.grpc.send(
            Json.obj().put("id", Json.text(review, "id")).put("approved", true)
          );
        } catch (Exception e) {
          return Json.obj().put("state", "cancelled");
        }
      });
      long until = System.nanoTime() + 3_000_000_000L;
      while (!engine.grpc.busy.get() && System.nanoTime() < until) Thread.sleep(10);
      engine.grpc.cancel();
      assertNotEquals(
        "completed",
        Json.text(future.get(5, java.util.concurrent.TimeUnit.SECONDS), "state")
      );
    } finally {
      server.shutdownNow();
      server.awaitTermination();
    }
  }
}
