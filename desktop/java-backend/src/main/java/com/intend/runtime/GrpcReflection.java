package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.google.protobuf.*;
import io.grpc.*;
import io.grpc.reflection.v1.*;
import io.grpc.stub.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Explicit selected reflection protocol. Untrusted descriptors are data, never source code. */
final class GrpcReflection {

  final GrpcInspector owner;
  ObjectNode review;
  String reviewedBearer = "";

  GrpcReflection(GrpcInspector owner) {
    this.owner = owner;
  }

  synchronized void decline() {
    review = null;
    reviewedBearer = "";
  }

  synchronized JsonNode prepare(JsonNode args) {
    Json.require(!owner.busy.get(), "gRPC active");
    decline();
    Json.fields(args, Set.of("endpoint", "service", "useBearer", "version"), "Reflection review");
    String endpoint = Json.text(args, "endpoint"),
      service = Json.text(args, "service");
    GrpcInspector.endpoint(endpoint);
    Json.require(
      service.isEmpty() ||
        (service.length() <= 512 &&
          service.matches("[A-Za-z_][A-Za-z0-9_]*(\\.[A-Za-z_][A-Za-z0-9_]*)*")),
      "Choose literal fully qualified service name up to512characters"
    );
    Json.require(
      !args.has("useBearer") || args.path("useBearer").isBoolean(),
      "Invalid bearer flag"
    );
    String version = args.path("version").asText("v1");
    Json.require(
      (!args.has("version") || args.path("version").isTextual()) &&
        Set.of("v1", "v1alpha").contains(version),
      "Choose reflection v1 or deprecated v1alpha"
    );
    boolean auth = args.path("useBearer").asBoolean();
    String bearer = auth ? owner.engine.secrets.getOrDefault("grpc:bearer", "") : "";
    Json.require(
      !auth ||
        (!bearer.isEmpty() &&
          bearer.length() <= 8192 &&
          bearer.chars().allMatch(c -> c >= 33 && c <= 126)),
      "Enter ASCII session bearer1..8192"
    );
    reviewedBearer = bearer;
    review = Json.obj()
      .put("id", UUID.randomUUID().toString())
      .put("expiresAt", System.currentTimeMillis() + 120000)
      .put("endpoint", endpoint)
      .put("service", service)
      .put("version", version)
      .put("useBearer", auth)
      .put(
        "credential",
        auth
          ? "Session bearer sent to exact endpoint,hidden value;local plaintext can read it."
          : "No credentials"
      )
      .put(
        "effect",
        "One grpc.reflection." +
          version +
          ".ServerReflection/ServerReflectionInfo call (v1alpha is deprecated): " +
          (service.isEmpty() ? "list_services" : "file_containing_symbol=" + service) +
          ". Endpoint sees host/peer and query,may incur costs.15sdeadline/one response/1MBdescriptors/100files/500services. No application RPC,automatic fallback/retry/dependency queries. Names/schema may be private;session-only,no save or AI sharing. Reflection must be enabled by server. Separate exact review before application calls."
      );
    return review.deepCopy();
  }

  JsonNode send(JsonNode args) throws Exception {
    Json.require(owner.busy.compareAndSet(false, true), "gRPC active");
    owner.cancelled = false;
    try {
      ObjectNode snap;
      String bearer;
      synchronized (this) {
        Json.require(
          review != null &&
            Json.text(args, "id").equals(Json.text(review, "id")) &&
            args.path("approved").isBoolean() &&
            args.path("approved").asBoolean() &&
            review.path("expiresAt").asLong() > System.currentTimeMillis(),
          "Reflection review missing/expired/declined"
        );
        snap = review;
        bearer = reviewedBearer;
        decline();
      }
      Json.require(
        bearer.equals(
          snap.path("useBearer").asBoolean()
            ? owner.engine.secrets.getOrDefault("grpc:bearer", "")
            : ""
        ),
        "gRPC bearer changed;no connection made"
      );
      Json.require(!owner.engine.closed && !owner.cancelled, "Reflection cancelled");
      var u = GrpcInspector.endpoint(Json.text(snap, "endpoint"));
      var builder = io.grpc.netty.shaded.io.grpc.netty.NettyChannelBuilder.forAddress(
        u.getHost(),
        u.getPort() == -1 ? (u.getScheme().equals("https") ? 443 : 80) : u.getPort()
      )
        .disableRetry()
        .maxInboundMessageSize(1100000)
        .maxInboundMetadataSize(16384);
      if (u.getScheme().equals("http")) builder.usePlaintext();
      else builder.useTransportSecurity();
      ManagedChannel c = builder.build();
      owner.channel = c;
      try {
        Json.require(!owner.cancelled && !owner.engine.closed, "Reflection cancelled");
        Channel transport = c;
        if (snap.path("useBearer").asBoolean()) {
          Metadata m = new Metadata();
          m.put(
            Metadata.Key.of("authorization", Metadata.ASCII_STRING_MARSHALLER),
            "Bearer " + bearer
          );
          transport = ClientInterceptors.intercept(c, MetadataUtils.newAttachHeadersInterceptor(m));
        }
        String service = Json.text(snap, "service");
        var request = ServerReflectionRequest.newBuilder();
        if (service.isEmpty()) request.setListServices("");
        else request.setFileContainingSymbol(service);
        var expected = request.build();
        var done = new CompletableFuture<Void>();
        var response = new AtomicReference<ServerReflectionResponse>();
        var reflectedMethod = ServerReflectionGrpc.getServerReflectionInfoMethod()
          .toBuilder()
          .setFullMethodName(
            "grpc.reflection." +
              snap.path("version").asText() +
              ".ServerReflection/ServerReflectionInfo"
          )
          .build();
        var call = transport.newCall(
          reflectedMethod,
          CallOptions.DEFAULT.withDeadlineAfter(15, TimeUnit.SECONDS)
        );
        var sender = ClientCalls.asyncBidiStreamingCall(
          call,
          new StreamObserver<ServerReflectionResponse>() {
            public void onNext(ServerReflectionResponse r) {
              if (
                !r.getOriginalRequest().equals(expected) ||
                r.getSerializedSize() > 1100000 ||
                !response.compareAndSet(null, r)
              ) {
                done.completeExceptionally(
                  new IllegalArgumentException("Unexpected/duplicate reflection response;discarded")
                );
                call.cancel("Invalid reflection response", null);
              }
            }

            public void onError(Throwable error) {
              done.completeExceptionally(error);
            }

            public void onCompleted() {
              done.complete(null);
            }
          }
        );
        sender.onNext(expected);
        sender.onCompleted();
        try {
          done.get(16, TimeUnit.SECONDS);
        } catch (ExecutionException error) {
          Throwable cause = error.getCause();
          if (cause instanceof StatusRuntimeException status) throw status;
          throw new IllegalArgumentException("Reflection incomplete;response discarded,no retry");
        } finally {
          call.cancel("Reflection finished", null);
        }
        Json.require(!owner.cancelled && !owner.engine.closed, "Reflection cancelled;discarded");
        var result = response.get();
        Json.require(result != null, "Empty reflection response;incomplete");
        if (result.hasErrorResponse()) return Json.obj()
          .put("state", "reflection-error")
          .put("code", result.getErrorResponse().getErrorCode())
          .put("note", "Server reflection error. Private description omitted. No fallback/retry.");
        if (service.isEmpty()) {
          Json.require(result.hasListServicesResponse(), "Unexpected reflection result");
          var values = result.getListServicesResponse().getServiceList();
          Json.require(values.size() <= 500, "Reflection service limit500");
          ArrayNode names = Json.arr();
          Set<String> seen = new HashSet<>();
          for (var value : values) {
            String name = value.getName();
            Json.require(
              name.length() <= 512 &&
                name.matches("[A-Za-z_][A-Za-z0-9_]*(\\.[A-Za-z_][A-Za-z0-9_]*)*"),
              "Malformed reflected service name"
            );
            if (seen.add(name)) names.add(name);
          }
          ObjectNode report = Json.obj()
            .put("state", "completed")
            .put(
              "note",
              "Selected reflection protocol names only,not endpoint availability/business proof. Select a service and review descriptor lookup separately. Session-only,no automatic application call."
            );
          report.set("services", names);
          return report;
        }
        Json.require(result.hasFileDescriptorResponse(), "Unexpected reflection descriptor result");
        var files = result.getFileDescriptorResponse().getFileDescriptorProtoList();
        Json.require(
          !files.isEmpty() && files.size() <= 100,
          "Reflection descriptor file bound1..100"
        );
        var set = DescriptorProtos.FileDescriptorSet.newBuilder();
        int total = 0;
        for (var bytes : files) {
          Json.require((total += bytes.size()) <= 1024 * 1024, "Reflection descriptor limit1MB");
          set.addFile(DescriptorProtos.FileDescriptorProto.parseFrom(bytes));
        }
        byte[] encoded = set.build().toByteArray();
        Json.require(encoded.length <= 1024 * 1024, "Reflection descriptor set limit1MB");
        String descriptor = Base64.getEncoder().encodeToString(encoded);
        var schema = GrpcInspector.schema(descriptor);
        Json.require(
          schema
            .methods()
            .keySet()
            .stream()
            .anyMatch(name -> name.startsWith(service + "/")),
          "Reflected descriptor lacks selected service methods"
        );
        ObjectNode report = Json.obj()
          .put("state", "completed")
          .put("service", service)
          .put("descriptor", descriptor)
          .put("descriptorBytes", encoded.length)
          .put(
            "note",
            "Untrusted server-supplied descriptor data,all imports required. No dependency followup or source execution. Session-only;existing request unchanged. Application call requires separate exact review."
          );
        report.set("methods", GrpcInspector.inspect(descriptor).path("methods"));
        return report;
      } finally {
        owner.channel = null;
        c.shutdownNow();
        c.awaitTermination(2, TimeUnit.SECONDS);
      }
    } catch (StatusRuntimeException error) {
      return Json.obj()
        .put("state", "grpc-error")
        .put("status", error.getStatus().getCode().name())
        .put(
          "note",
          "Selected reflection protocol failed or unsupported. No automatic version fallback/retry/application RPC. Private description/metadata omitted."
        );
    } finally {
      owner.busy.set(false);
    }
  }
}
