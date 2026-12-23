package com.intend.runtime;

import com.google.protobuf.*;
import io.grpc.*;
import io.grpc.protobuf.*;
import io.grpc.stub.*;
import java.nio.file.*;

public class GrpcReflectionFixture {

  public static void main(String[] args) throws Exception {
    Path out = Path.of(System.getenv("INTEND_TEST_OUTPUT"));
    var schema = GrpcInspector.schema(GrpcInspectorTest.descriptor());
    var input = schema.methods().get("fixture.Echo/Say").getInputType();
    var method = MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
      .setType(MethodDescriptor.MethodType.UNARY)
      .setFullMethodName("fixture.Echo/Say")
      .setRequestMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(input)))
      .setResponseMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(input)))
      .build();
    class Supplier implements ProtoFileDescriptorSupplier, ProtoServiceDescriptorSupplier {

      public Descriptors.FileDescriptor getFileDescriptor() {
        return schema.files().get("fixture.proto");
      }

      public Descriptors.ServiceDescriptor getServiceDescriptor() {
        return getFileDescriptor().findServiceByName("Echo");
      }
    }
    var service = ServerServiceDefinition.builder(
      ServiceDescriptor.newBuilder("fixture.Echo")
        .setSchemaDescriptor(new Supplier())
        .addMethod(method)
        .build()
    )
      .addMethod(
        method,
        ServerCalls.asyncUnaryCall((DynamicMessage q, StreamObserver<DynamicMessage> o) -> {
          try {
            Files.writeString(out.resolve("reflection-application.txt"), q.toString());
            o.onNext(q);
            o.onCompleted();
          } catch (Exception e) {
            o.onError(e);
          }
        })
      )
      .build();
    var auth = new ServerInterceptor() {
      public <Q, S> ServerCall.Listener<Q> interceptCall(
        ServerCall<Q, S> call,
        Metadata m,
        ServerCallHandler<Q, S> next
      ) {
        try {
          Files.writeString(
            out.resolve("reflection-calls.txt"),
            call.getMethodDescriptor().getFullMethodName() +
              " auth=" +
              "Bearer fixture-reflection-secret".equals(
                m.get(Metadata.Key.of("authorization", Metadata.ASCII_STRING_MARSHALLER))
              ) +
              "\n",
            StandardOpenOption.CREATE,
            StandardOpenOption.APPEND
          );
        } catch (Exception e) {
          throw new RuntimeException(e);
        }
        return next.startCall(call, m);
      }
    };
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(4322)
      .intercept(auth)
      .addService(service)
      .addService(
        args.length > 0
          ? io.grpc.protobuf.services.ProtoReflectionService.newInstance()
          : io.grpc.protobuf.services.ProtoReflectionServiceV1.newInstance()
      )
      .build()
      .start();
    server.awaitTermination();
  }
}
