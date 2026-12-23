package com.intend.runtime;

import com.google.protobuf.*;
import io.grpc.*;
import io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder;
import io.grpc.protobuf.ProtoUtils;
import io.grpc.stub.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

public class GrpcSessionFixture {

  static DescriptorProtos.FileDescriptorProto file() {
    return DescriptorProtos.FileDescriptorProto.newBuilder()
      .setName("fixture.proto")
      .setPackage("fixture")
      .setSyntax("proto3")
      .addDependency("google/protobuf/any.proto")
      .addMessageType(
        DescriptorProtos.DescriptorProto.newBuilder()
          .setName("Message")
          .addField(
            DescriptorProtos.FieldDescriptorProto.newBuilder()
              .setName("text")
              .setNumber(1)
              .setType(DescriptorProtos.FieldDescriptorProto.Type.TYPE_STRING)
          )
          .addField(
            DescriptorProtos.FieldDescriptorProto.newBuilder()
              .setName("details")
              .setNumber(2)
              .setType(DescriptorProtos.FieldDescriptorProto.Type.TYPE_MESSAGE)
              .setTypeName(".google.protobuf.Any")
          )
      )
      .addService(
        DescriptorProtos.ServiceDescriptorProto.newBuilder()
          .setName("Echo")
          .addMethod(method("Unary", false))
          .addMethod(method("Stream", true))
          .addMethod(method("Slow", true))
          .addMethod(method("Fail", false))
          .addMethod(method("Client", false).setClientStreaming(true))
          .addMethod(method("Bidi", true).setClientStreaming(true))
      )
      .build();
  }

  static DescriptorProtos.MethodDescriptorProto.Builder method(String name, boolean stream) {
    return DescriptorProtos.MethodDescriptorProto.newBuilder()
      .setName(name)
      .setInputType(".fixture.Message")
      .setOutputType(".fixture.Message")
      .setServerStreaming(stream);
  }

  static String descriptor() {
    return Base64.getEncoder().encodeToString(
      DescriptorProtos.FileDescriptorSet.newBuilder()
        .addFile(AnyProto.getDescriptor().toProto())
        .addFile(file())
        .build()
        .toByteArray()
    );
  }

  static Server server(int port) throws Exception {
    var fd = Descriptors.FileDescriptor.buildFrom(file(), new Descriptors.FileDescriptor[] {
      AnyProto.getDescriptor(),
    });
    var message = fd.findMessageTypeByName("Message");
    var d = DynamicMessage.getDefaultInstance(message);
    var builder = ServerServiceDefinition.builder("fixture.Echo");
    for (String name : List.of("Unary", "Stream", "Slow", "Fail", "Client", "Bidi")) {
      boolean stream = Set.of("Stream", "Slow", "Bidi").contains(name);
      var method = MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
        .setType(
          Set.of("Client", "Bidi").contains(name)
            ? stream
              ? MethodDescriptor.MethodType.BIDI_STREAMING
              : MethodDescriptor.MethodType.CLIENT_STREAMING
            : stream
              ? MethodDescriptor.MethodType.SERVER_STREAMING
              : MethodDescriptor.MethodType.UNARY
        )
        .setFullMethodName("fixture.Echo/" + name)
        .setRequestMarshaller(ProtoUtils.marshaller(d))
        .setResponseMarshaller(ProtoUtils.marshaller(d))
        .build();
      if (Set.of("Client", "Bidi").contains(name)) {
        ServerCalls.ClientStreamingMethod<DynamicMessage, DynamicMessage> handler = observer ->
          new StreamObserver<>() {
            DynamicMessage last;

            public void onNext(DynamicMessage value) {
              last = value;
              if (name.equals("Bidi")) observer.onNext(value);
            }

            public void onError(Throwable t) {}

            public void onCompleted() {
              if (name.equals("Client")) observer.onNext(last);
              observer.onCompleted();
            }
          };
        if (stream) builder.addMethod(
          method,
          ServerCalls.<DynamicMessage, DynamicMessage>asyncBidiStreamingCall(observer ->
            handler.invoke(observer)
          )
        );
        else builder.addMethod(method, ServerCalls.asyncClientStreamingCall(handler));
      } else if (stream) builder.addMethod(
        method,
        ServerCalls.asyncServerStreamingCall((input, observer) -> {
          observer.onNext(input);
          if (name.equals("Stream")) {
            observer.onNext(input);
            observer.onCompleted();
          }
        })
      );
      else builder.addMethod(
        method,
        ServerCalls.asyncUnaryCall((input, observer) -> {
          if (name.equals("Fail")) observer.onError(
            Status.PERMISSION_DENIED.withDescription(
              "fixture private server message"
            ).asRuntimeException()
          );
          else {
            observer.onNext(input);
            observer.onCompleted();
          }
        })
      );
    }
    return NettyServerBuilder.forPort(port)
      .addService(
        ServerInterceptors.intercept(
          builder.build(),
          new ServerInterceptor() {
            public <Q, S> ServerCall.Listener<Q> interceptCall(
              ServerCall<Q, S> call,
              Metadata headers,
              ServerCallHandler<Q, S> next
            ) {
              String out = System.getenv("INTEND_TEST_OUTPUT");
              byte[] value = headers.get(
                Metadata.Key.of("fixture-bin", Metadata.BINARY_BYTE_MARSHALLER)
              );
              if (out != null) try {
                Files.writeString(
                  Path.of(out, "grpc-metadata.json"),
                  "{\"binary\":\"" +
                    (value == null ? "" : Base64.getEncoder().encodeToString(value)) +
                    "\",\"ascii\":\"" +
                    headers.get(
                      Metadata.Key.of("fixture-ascii", Metadata.ASCII_STRING_MARSHALLER)
                    ) +
                    "\"}"
                );
              } catch (Exception e) {
                throw new RuntimeException(e);
              }
              return next.startCall(
                new ForwardingServerCall.SimpleForwardingServerCall<Q, S>(call) {
                  public void sendHeaders(Metadata metadata) {
                    metadata.put(
                      Metadata.Key.of("fixture-header", Metadata.ASCII_STRING_MARSHALLER),
                      "private-header"
                    );
                    metadata.put(
                      Metadata.Key.of("fixture-header-bin", Metadata.BINARY_BYTE_MARSHALLER),
                      new byte[] { 0, (byte) 255, 65 }
                    );
                    super.sendHeaders(metadata);
                  }

                  public void close(Status status, Metadata trailers) {
                    trailers.put(
                      Metadata.Key.of("fixture-trailer", Metadata.ASCII_STRING_MARSHALLER),
                      "private-trailer"
                    );
                    trailers.put(
                      Metadata.Key.of("fixture-trailer-bin", Metadata.BINARY_BYTE_MARSHALLER),
                      new byte[] { 0, 1, 2 }
                    );
                    super.close(status, trailers);
                  }
                },
                headers
              );
            }
          }
        )
      )
      .build()
      .start();
  }

  public static void main(String[] args) throws Exception {
    Files.writeString(Path.of(args[0]), descriptor());
    var s = server(4322);
    java.lang.Runtime.getRuntime().addShutdownHook(new Thread(s::shutdownNow));
    s.awaitTermination();
  }
}
