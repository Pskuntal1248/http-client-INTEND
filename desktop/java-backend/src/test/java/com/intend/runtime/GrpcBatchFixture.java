package com.intend.runtime;

import com.google.protobuf.*;
import io.grpc.*;
import io.grpc.protobuf.*;
import io.grpc.stub.*;
import java.nio.file.*;
import java.util.*;

public class GrpcBatchFixture {

  public static void main(String[] args) throws Exception {
    Path out = Path.of(System.getenv("INTEND_TEST_OUTPUT"));
    String descriptor = GrpcBatchTest.descriptor();
    Files.write(out.resolve("batch.pb"), Base64.getDecoder().decode(descriptor));
    var type = GrpcInspector.schema(descriptor)
      .methods()
      .get("fixture.Batch/Client")
      .getInputType();
    var d = DynamicMessage.getDefaultInstance(type);
    var service = ServerServiceDefinition.builder("fixture.Batch");
    for (String name : List.of("Client", "Bidi", "Slow", "Fail", "Overflow")) {
      boolean bidi = !name.equals("Client");
      var method = MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
        .setType(
          bidi
            ? MethodDescriptor.MethodType.BIDI_STREAMING
            : MethodDescriptor.MethodType.CLIENT_STREAMING
        )
        .setFullMethodName("fixture.Batch/" + name)
        .setRequestMarshaller(ProtoUtils.marshaller(d))
        .setResponseMarshaller(ProtoUtils.marshaller(d))
        .build();
      ServerCalls.ClientStreamingMethod<DynamicMessage, DynamicMessage> handler = observer -> {
        try {
          Files.writeString(
            out.resolve("batch-calls.txt"),
            name + "\n",
            StandardOpenOption.CREATE,
            StandardOpenOption.APPEND
          );
        } catch (Exception e) {
          throw new RuntimeException(e);
        }
        return new StreamObserver<>() {
          DynamicMessage last;

          public void onNext(DynamicMessage x) {
            last = x;
            try {
              Files.writeString(
                out.resolve("batch-" + name + ".txt"),
                x.getField(type.findFieldByName("text")) + "\n",
                StandardOpenOption.CREATE,
                StandardOpenOption.APPEND
              );
            } catch (Exception e) {
              throw new RuntimeException(e);
            }
            if (name.equals("Bidi")) observer.onNext(x);
          }

          public void onError(Throwable e) {}

          public void onCompleted() {
            if (name.equals("Slow")) return;
            if (name.equals("Fail")) {
              observer.onError(
                Status.PERMISSION_DENIED.withDescription(
                  "private fixture description"
                ).asRuntimeException()
              );
              return;
            }
            if (name.equals("Client")) observer.onNext(last);
            if (name.equals("Overflow")) for (int i = 0; i < 101; i++) observer.onNext(last);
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
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(4322)
      .addService(service.build())
      .build()
      .start();
    java.lang.Runtime.getRuntime().addShutdownHook(new Thread(server::shutdownNow));
    server.awaitTermination();
  }
}
