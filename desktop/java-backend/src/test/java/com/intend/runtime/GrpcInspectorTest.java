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

class GrpcInspectorTest {

  @TempDir
  Path temp;

  static String descriptor() {
    var message = DescriptorProtos.DescriptorProto.newBuilder()
      .setName("Text")
      .addField(
        DescriptorProtos.FieldDescriptorProto.newBuilder()
          .setName("text")
          .setNumber(1)
          .setType(DescriptorProtos.FieldDescriptorProto.Type.TYPE_STRING)
      );
    var service = DescriptorProtos.ServiceDescriptorProto.newBuilder()
      .setName("Echo")
      .addMethod(
        DescriptorProtos.MethodDescriptorProto.newBuilder()
          .setName("Say")
          .setInputType(".fixture.Text")
          .setOutputType(".fixture.Text")
      )
      .addMethod(
        DescriptorProtos.MethodDescriptorProto.newBuilder()
          .setName("Stream")
          .setInputType(".fixture.Text")
          .setOutputType(".fixture.Text")
          .setServerStreaming(true)
      );
    return Base64.getEncoder().encodeToString(
      DescriptorProtos.FileDescriptorSet.newBuilder()
        .addFile(
          DescriptorProtos.FileDescriptorProto.newBuilder()
            .setName("fixture.proto")
            .setPackage("fixture")
            .setSyntax("proto3")
            .addMessageType(message)
            .addService(service)
        )
        .build()
        .toByteArray()
    );
  }

  @Test
  void realUnaryWithDescriptorJSONAndSingleUse() throws Exception {
    String descriptor = descriptor();
    var parsed = GrpcInspector.schema(descriptor);
    var input = parsed.methods().get("fixture.Echo/Say").getInputType();
    var method = io.grpc.MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
      .setType(io.grpc.MethodDescriptor.MethodType.UNARY)
      .setFullMethodName("fixture.Echo/Say")
      .setRequestMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(input)))
      .setResponseMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(input)))
      .build();
    var calls = new AtomicInteger();
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(0)
      .addService(
        ServerServiceDefinition.builder("fixture.Echo")
          .addMethod(
            method,
            ServerCalls.asyncUnaryCall(
              (DynamicMessage request, StreamObserver<DynamicMessage> observer) -> {
                calls.incrementAndGet();
                observer.onNext(request);
                observer.onCompleted();
              }
            )
          )
          .build()
      )
      .build()
      .start();
    try (var engine = new Engine(new Store(temp))) {
      var args = Json.obj()
        .put("descriptor", descriptor)
        .put("endpoint", "http://127.0.0.1:" + server.getPort())
        .put("method", "fixture.Echo/Say")
        .put("message", "{\"text\":\"fixture-private-雪\"}");
      var review = engine.grpc.prepare(args);
      assertEquals(0, calls.get());
      assertFalse(review.has("descriptor"));
      var send = Json.obj().put("id", Json.text(review, "id")).put("approved", true);
      var result = engine.grpc.send(send);
      assertEquals("completed", result.path("state").asText());
      assertTrue(result.path("response").asText().contains("fixture-private-雪"));
      assertEquals(1, calls.get());
      assertThrows(Exception.class, () -> engine.grpc.send(send));
      args.put("message", "{\"unknown\":1}");
      assertThrows(Exception.class, () -> engine.grpc.prepare(args));
    } finally {
      server.shutdownNow();
      server.awaitTermination();
    }
  }

  @Test
  void invalidDescriptorsAndRemotePlaintextRefuse() {
    assertThrows(Exception.class, () -> GrpcInspector.schema("notbase64"));
    assertThrows(Exception.class, () -> GrpcInspector.endpoint("http://example.com:50051"));
    assertThrows(Exception.class, () -> GrpcInspector.endpoint("https://example.com/path"));
  }
}
