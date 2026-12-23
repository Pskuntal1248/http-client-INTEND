package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.google.protobuf.*;
import io.grpc.*;
import io.grpc.reflection.v1.*;
import io.grpc.stub.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class GrpcReflectionTest {

  @TempDir
  Path temp;

  @Test
  void namesDescriptorsSingleUseAndNoApplicationCall() throws Exception {
    var calls = new AtomicInteger();
    var proto = GrpcInspector.schema(GrpcInspectorTest.descriptor())
      .files()
      .get("fixture.proto")
      .toProto()
      .toByteString();
    var service = new ServerReflectionGrpc.ServerReflectionImplBase() {
      public StreamObserver<ServerReflectionRequest> serverReflectionInfo(
        StreamObserver<ServerReflectionResponse> out
      ) {
        return new StreamObserver<>() {
          public void onNext(ServerReflectionRequest q) {
            calls.incrementAndGet();
            var r = ServerReflectionResponse.newBuilder().setOriginalRequest(q);
            if (q.hasListServices()) r.setListServicesResponse(
              ListServiceResponse.newBuilder().addService(
                ServiceResponse.newBuilder().setName("fixture.Echo")
              )
            );
            else r.setFileDescriptorResponse(
              FileDescriptorResponse.newBuilder().addFileDescriptorProto(proto)
            );
            out.onNext(r.build());
          }

          public void onError(Throwable t) {}

          public void onCompleted() {
            out.onCompleted();
          }
        };
      }
    };
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(0)
      .addService(service)
      .build()
      .start();
    try (var e = new Engine(new Store(temp))) {
      var args = Json.obj()
        .put("endpoint", "http://127.0.0.1:" + server.getPort())
        .put("service", "");
      var review = e.grpc.reflection.prepare(args);
      assertEquals(0, calls.get());
      var send = Json.obj().put("id", Json.text(review, "id")).put("approved", true);
      var result = e.grpc.reflection.send(send);
      assertEquals("fixture.Echo", result.path("services").path(0).asText());
      assertEquals(1, calls.get());
      assertThrows(Exception.class, () -> e.grpc.reflection.send(send));
      args.put("service", "fixture.Echo");
      review = e.grpc.reflection.prepare(args);
      result = e.grpc.reflection.send(
        Json.obj().put("id", Json.text(review, "id")).put("approved", true)
      );
      assertEquals(2, result.path("methods").size());
      assertEquals(2, calls.get());
      assertEquals(2, GrpcInspector.schema(result.path("descriptor").asText()).methods().size());
      assertFalse(Files.exists(temp.resolve("workspace.json")));
    } finally {
      server.shutdownNow();
      server.awaitTermination();
    }
  }

  @Test
  void errorsDoNotLeakAndMalformedResponseRefuses() throws Exception {
    var count = new AtomicInteger();
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(0)
      .addService(
        new ServerReflectionGrpc.ServerReflectionImplBase() {
          public StreamObserver<ServerReflectionRequest> serverReflectionInfo(
            StreamObserver<ServerReflectionResponse> out
          ) {
            return new StreamObserver<>() {
              public void onNext(ServerReflectionRequest q) {
                if (count.incrementAndGet() == 1) out.onNext(
                  ServerReflectionResponse.newBuilder()
                    .setOriginalRequest(q)
                    .setErrorResponse(
                      ErrorResponse.newBuilder().setErrorCode(5).setErrorMessage("private-marker")
                    )
                    .build()
                );
                else {
                  out.onNext(
                    ServerReflectionResponse.newBuilder()
                      .setOriginalRequest(q)
                      .setListServicesResponse(
                        ListServiceResponse.newBuilder().addService(
                          ServiceResponse.newBuilder().setName("bad\nname")
                        )
                      )
                      .build()
                  );
                }
              }

              public void onError(Throwable t) {}

              public void onCompleted() {
                out.onCompleted();
              }
            };
          }
        }
      )
      .build()
      .start();
    try (var e = new Engine(new Store(temp))) {
      var args = Json.obj()
        .put("endpoint", "http://127.0.0.1:" + server.getPort())
        .put("service", "");
      var r = e.grpc.reflection.prepare(args);
      var result = e.grpc.reflection.send(
        Json.obj().put("id", Json.text(r, "id")).put("approved", true)
      );
      assertEquals(5, result.path("code").asInt());
      assertFalse(result.toString().contains("private-marker"));
      r = e.grpc.reflection.prepare(args);
      final String id = Json.text(r, "id");
      assertThrows(Exception.class, () ->
        e.grpc.reflection.send(Json.obj().put("id", id).put("approved", true))
      );
      assertFalse(e.grpc.busy.get());
      assertThrows(Exception.class, () ->
        e.grpc.reflection.prepare(args.put("service", "bad/name"))
      );
      assertThrows(Exception.class, () ->
        e.grpc.reflection.prepare(args.put("service", "").put("endpoint", "http://example.com"))
      );
    } finally {
      server.shutdownNow();
      server.awaitTermination();
    }
  }

  @Test
  void changedCredentialsDeclineAndCancelledCall() throws Exception {
    var entered = new java.util.concurrent.CountDownLatch(1);
    var calls = new AtomicInteger();
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(0)
      .addService(
        new ServerReflectionGrpc.ServerReflectionImplBase() {
          public StreamObserver<ServerReflectionRequest> serverReflectionInfo(
            StreamObserver<ServerReflectionResponse> out
          ) {
            return new StreamObserver<>() {
              public void onNext(ServerReflectionRequest q) {
                calls.incrementAndGet();
                entered.countDown();
              }

              public void onError(Throwable t) {}

              public void onCompleted() {}
            };
          }
        }
      )
      .build()
      .start();
    try (var e = new Engine(new Store(temp))) {
      var args = Json.obj()
        .put("endpoint", "http://127.0.0.1:" + server.getPort())
        .put("service", "")
        .put("useBearer", true);
      e.secrets.put("grpc:bearer", "first");
      var r = e.grpc.reflection.prepare(args);
      String first = Json.text(r, "id");
      e.secrets.put("grpc:bearer", "second");
      assertThrows(Exception.class, () ->
        e.grpc.reflection.send(Json.obj().put("id", first).put("approved", true))
      );
      assertEquals(0, calls.get());
      r = e.grpc.reflection.prepare(args);
      String declined = Json.text(r, "id");
      e.grpc.decline();
      assertThrows(Exception.class, () ->
        e.grpc.reflection.send(Json.obj().put("id", declined).put("approved", true))
      );
      r = e.grpc.reflection.prepare(args);
      String id = Json.text(r, "id");
      var pool = java.util.concurrent.Executors.newSingleThreadExecutor();
      try {
        var future = pool.submit(() ->
          e.grpc.reflection.send(Json.obj().put("id", id).put("approved", true))
        );
        assertTrue(entered.await(3, java.util.concurrent.TimeUnit.SECONDS));
        assertThrows(Exception.class, () -> e.grpc.prepare(Json.obj()));
        e.grpc.cancel();
        var result = future.get(4, java.util.concurrent.TimeUnit.SECONDS);
        assertEquals("grpc-error", result.path("state").asText());
        assertFalse(result.has("descriptor"));
        assertFalse(e.grpc.busy.get());
        assertEquals(1, calls.get());
      } finally {
        pool.shutdownNow();
      }
    } finally {
      server.shutdownNow();
      server.awaitTermination();
    }
  }

  @Test
  void oversizedAndWrongQueryRepliesDiscarded() throws Exception {
    var counter = new AtomicInteger();
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(0)
      .addService(
        new ServerReflectionGrpc.ServerReflectionImplBase() {
          public StreamObserver<ServerReflectionRequest> serverReflectionInfo(
            StreamObserver<ServerReflectionResponse> out
          ) {
            return new StreamObserver<>() {
              public void onNext(ServerReflectionRequest q) {
                var r = ServerReflectionResponse.newBuilder().setOriginalRequest(q);
                if (counter.incrementAndGet() == 1) {
                  var list = ListServiceResponse.newBuilder();
                  for (int n = 0; n < 501; n++) list.addService(
                    ServiceResponse.newBuilder().setName("fixture.Name" + n)
                  );
                  r.setListServicesResponse(list);
                } else r.setOriginalRequest(
                  ServerReflectionRequest.newBuilder().setFileContainingSymbol("other.Service")
                ).setListServicesResponse(ListServiceResponse.newBuilder());
                out.onNext(r.build());
              }

              public void onError(Throwable t) {}

              public void onCompleted() {
                out.onCompleted();
              }
            };
          }
        }
      )
      .build()
      .start();
    try (var e = new Engine(new Store(temp))) {
      for (int n = 0; n < 2; n++) {
        var r = e.grpc.reflection.prepare(
          Json.obj()
            .put("endpoint", "http://127.0.0.1:" + server.getPort())
            .put("service", "")
        );
        String id = Json.text(r, "id");
        assertThrows(Exception.class, () ->
          e.grpc.reflection.send(Json.obj().put("id", id).put("approved", true))
        );
        assertFalse(e.grpc.busy.get());
      }
    } finally {
      server.shutdownNow();
      server.awaitTermination();
    }
  }

  @Test
  void alphaRequiresExplicitSelectionNoFallback() throws Exception {
    var calls = new AtomicInteger();
    var server = io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder.forPort(0)
      .addService(
        new io.grpc.reflection.v1alpha.ServerReflectionGrpc.ServerReflectionImplBase() {
          public StreamObserver<io.grpc.reflection.v1alpha.ServerReflectionRequest> serverReflectionInfo(
            StreamObserver<io.grpc.reflection.v1alpha.ServerReflectionResponse> out
          ) {
            return new StreamObserver<>() {
              public void onNext(io.grpc.reflection.v1alpha.ServerReflectionRequest q) {
                calls.incrementAndGet();
                out.onNext(
                  io.grpc.reflection.v1alpha.ServerReflectionResponse.newBuilder()
                    .setOriginalRequest(q)
                    .setListServicesResponse(
                      io.grpc.reflection.v1alpha.ListServiceResponse.newBuilder().addService(
                        io.grpc.reflection.v1alpha.ServiceResponse.newBuilder().setName(
                          "fixture.Alpha"
                        )
                      )
                    )
                    .build()
                );
              }

              public void onError(Throwable t) {}

              public void onCompleted() {
                out.onCompleted();
              }
            };
          }
        }
      )
      .build()
      .start();
    try (var e = new Engine(new Store(temp))) {
      var args = Json.obj()
        .put("endpoint", "http://127.0.0.1:" + server.getPort())
        .put("service", "");
      var r = e.grpc.reflection.prepare(args);
      assertEquals("v1", r.path("version").asText());
      var result = e.grpc.reflection.send(
        Json.obj().put("id", Json.text(r, "id")).put("approved", true)
      );
      assertEquals("UNIMPLEMENTED", result.path("status").asText());
      assertEquals(0, calls.get());
      r = e.grpc.reflection.prepare(args.put("version", "v1alpha"));
      assertTrue(r.path("effect").asText().contains("grpc.reflection.v1alpha.ServerReflection"));
      assertTrue(r.path("effect").asText().contains("deprecated"));
      result = e.grpc.reflection.send(
        Json.obj().put("id", Json.text(r, "id")).put("approved", true)
      );
      assertEquals("fixture.Alpha", result.path("services").path(0).asText());
      assertEquals(1, calls.get());
      assertThrows(Exception.class, () -> e.grpc.reflection.prepare(args.put("version", "auto")));
      assertThrows(Exception.class, () -> e.grpc.reflection.prepare(args.put("version", 1)));
    } finally {
      server.shutdownNow();
      server.awaitTermination();
    }
  }
}
