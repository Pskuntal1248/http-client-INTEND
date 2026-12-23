package com.intend.runtime;

import com.google.protobuf.*;
import io.grpc.*;
import io.grpc.protobuf.*;
import io.grpc.stub.*;
import java.nio.file.*;
import java.util.*;

public class GrpcFixture {

  public static void main(String[] args) throws Exception {
    String descriptor = GrpcInspectorTest.descriptor();
    Path out = Path.of(System.getenv("INTEND_TEST_OUTPUT"));
    Files.write(out.resolve("fixture.pb"), Base64.getDecoder().decode(descriptor));
    var input = GrpcInspector.schema(descriptor).methods().get("fixture.Echo/Say").getInputType();
    var method = MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
      .setType(MethodDescriptor.MethodType.UNARY)
      .setFullMethodName("fixture.Echo/Say")
      .setRequestMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(input)))
      .setResponseMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(input)))
      .build();
    var stream = method
      .toBuilder()
      .setType(MethodDescriptor.MethodType.SERVER_STREAMING)
      .setFullMethodName("fixture.Echo/Stream")
      .build();
    var auth = new ServerInterceptor() {
      public <ReqT, RespT> ServerCall.Listener<ReqT> interceptCall(
        ServerCall<ReqT, RespT> call,
        Metadata headers,
        ServerCallHandler<ReqT, RespT> next
      ) {
        try {
          Files.writeString(
            out.resolve("grpc-auth.txt"),
            Boolean.toString(
              "Bearer fixture-grpc-secret".equals(
                headers.get(Metadata.Key.of("authorization", Metadata.ASCII_STRING_MARSHALLER))
              )
            )
          );
        } catch (Exception error) {
          throw new RuntimeException(error);
        }
        return next.startCall(call, headers);
      }
    };
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(4322)
      .intercept(auth)
      .addService(
        ServerServiceDefinition.builder("fixture.Echo")
          .addMethod(
            method,
            ServerCalls.asyncUnaryCall(
              (DynamicMessage request, StreamObserver<DynamicMessage> observer) -> {
                try {
                  Files.writeString(
                    out.resolve("grpc-received.txt"),
                    request.getField(input.findFieldByName("text")).toString()
                  );
                  observer.onNext(request);
                  observer.onCompleted();
                } catch (Exception e) {
                  observer.onError(e);
                }
              }
            )
          )
          .addMethod(
            stream,
            ServerCalls.asyncServerStreamingCall(
              (DynamicMessage request, StreamObserver<DynamicMessage> observer) -> {
                try {
                  Files.writeString(
                    out.resolve("grpc-stream-received.txt"),
                    request.getField(input.findFieldByName("text")).toString()
                  );
                  for (int n = 0; n < 3; n++) observer.onNext(request);
                  if (
                    !request.getField(input.findFieldByName("text")).equals("fixture-hold")
                  ) observer.onCompleted();
                } catch (Exception e) {
                  observer.onError(e);
                }
              }
            )
          )
          .build()
      )
      .build()
      .start();
    server.awaitTermination();
  }
}
