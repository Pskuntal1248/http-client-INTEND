package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.google.protobuf.*;
import com.google.protobuf.util.JsonFormat;
import io.grpc.*;
import io.grpc.protobuf.ProtoUtils;
import io.grpc.stub.ClientCalls;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Descriptor-set driven explicit unary call. No reflection, protoc, generated code or arbitrary process. */
final class GrpcInspector {

  final GrpcReflection reflection = new GrpcReflection(this);
  final Engine engine;
  final AtomicBoolean busy = new AtomicBoolean();
  ObjectNode review;
  String reviewedBearer = "";
  volatile boolean cancelled;
  volatile ManagedChannel channel;

  GrpcInspector(Engine e) {
    engine = e;
  }

  record Schema(
    Map<String, Descriptors.FileDescriptor> files,
    Map<String, Descriptors.MethodDescriptor> methods
  ) {}

  static Schema schema(String base64) throws Exception {
    Json.require(base64.length() <= 1400000, "Descriptor set exceeds1MB");
    byte[] bytes;
    try {
      bytes = Base64.getDecoder().decode(base64);
    } catch (Exception error) {
      throw new IllegalArgumentException("Invalid descriptor set base64");
    }
    Json.require(bytes.length <= 1024 * 1024, "Descriptor set exceeds1MB");
    var set = DescriptorProtos.FileDescriptorSet.parseFrom(bytes);
    Json.require(set.getFileCount() > 0 && set.getFileCount() <= 100, "Descriptor files1..100");
    Map<String, DescriptorProtos.FileDescriptorProto> todo = new LinkedHashMap<>();
    for (var file : set.getFileList())
      Json.require(todo.putIfAbsent(file.getName(), file) == null, "Duplicate descriptor filename");
    Map<String, Descriptors.FileDescriptor> files = new LinkedHashMap<>();
    while (!todo.isEmpty()) {
      boolean progress = false;
      for (var entry : new ArrayList<>(todo.entrySet())) {
        var proto = entry.getValue();
        if (!files.keySet().containsAll(proto.getDependencyList())) continue;
        var dependencies = proto
          .getDependencyList()
          .stream()
          .map(files::get)
          .toArray(Descriptors.FileDescriptor[]::new);
        files.put(entry.getKey(), Descriptors.FileDescriptor.buildFrom(proto, dependencies));
        todo.remove(entry.getKey());
        progress = true;
      }
      Json.require(
        progress,
        "Missing/cyclic descriptor dependency; include imports in descriptor set"
      );
    }
    Map<String, Descriptors.MethodDescriptor> methods = new LinkedHashMap<>();
    for (var file : files.values())
      for (var service : file.getServices())
        for (var method : service.getMethods()) {
          Json.require(methods.size() < 500, "Descriptor method limit500");
          methods.put(service.getFullName() + "/" + method.getName(), method);
        }
    Json.require(!methods.isEmpty(), "Descriptor contains no service methods");
    return new Schema(files, methods);
  }

  static ObjectNode inspect(String base64) throws Exception {
    var schema = schema(base64);
    ArrayNode methods = Json.arr();
    for (var entry : schema.methods.entrySet()) {
      var method = entry.getValue();
      methods.add(
        Json.obj()
          .put("name", entry.getKey())
          .put("input", method.getInputType().getFullName())
          .put("output", method.getOutputType().getFullName())
          .put("clientStreaming", method.isClientStreaming())
          .put("serverStreaming", method.isServerStreaming())
      );
    }
    ObjectNode out = Json.obj().put(
      "note",
      "Local descriptor data only. Unary/server streams and reviewed bounded client/bidirectional message batches supported. This inspection is offline;separate reviewed v1 reflection can supply descriptor data. Proto compilation not supported."
    );
    out.set("methods", methods);
    return out;
  }

  static ObjectNode document(String base64, String methodName) throws Exception {
    var schema = schema(base64);
    var method = schema.methods.get(methodName);
    Json.require(method != null, "Choose a descriptor method");
    ArrayNode messages = Json.arr(),
      enums = Json.arr();
    Set<String> seen = new HashSet<>(),
      seenEnums = new HashSet<>();
    ArrayDeque<Descriptors.Descriptor> queue = new ArrayDeque<>();
    queue.add(method.getInputType());
    queue.add(method.getOutputType());
    int fields = 0;
    while (!queue.isEmpty()) {
      var message = queue.remove();
      if (!seen.add(message.getFullName())) continue;
      Json.require(seen.size() <= 100, "Method documentation message bound100");
      ArrayNode rows = Json.arr();
      for (var f : message.getFields()) {
        Json.require(++fields <= 2500, "Method documentation field bound2500");
        var row = Json.obj()
          .put("name", f.getName())
          .put("jsonName", f.getJsonName())
          .put("number", f.getNumber())
          .put("type", f.getType().name())
          .put("repeated", f.isRepeated())
          .put("required", f.isRequired())
          .put("map", f.isMapField())
          .put("oneof", f.getContainingOneof() == null ? "" : f.getContainingOneof().getName());
        if (f.getJavaType() == Descriptors.FieldDescriptor.JavaType.MESSAGE) {
          row.put("messageType", f.getMessageType().getFullName());
          queue.add(f.getMessageType());
        }
        if (f.getJavaType() == Descriptors.FieldDescriptor.JavaType.ENUM) {
          var e = f.getEnumType();
          row.put("enumType", e.getFullName());
          if (seenEnums.add(e.getFullName())) {
            Json.require(
              seenEnums.size() <= 100 && e.getValues().size() <= 1000,
              "Method documentation enum bound100/types1000values"
            );
            ArrayNode values = Json.arr();
            for (var v : e.getValues())
              values.add(Json.obj().put("name", v.getName()).put("number", v.getNumber()));
            enums.add(Json.obj().put("name", e.getFullName()).set("values", values));
          }
        }
        rows.add(row);
      }
      messages.add(Json.obj().put("name", message.getFullName()).set("fields", rows));
    }
    ObjectNode out = Json.obj()
      .put("format", "intend-local-grpc-method-docs-v1")
      .put("method", methodName)
      .put("input", method.getInputType().getFullName())
      .put("output", method.getOutputType().getFullName())
      .put("clientStreaming", method.isClientStreaming())
      .put("serverStreaming", method.isServerStreaming())
      .put(
        "note",
        "Local descriptor field inventory only. Names/types/JSON names/numbers and enum names may be private. Reachable message graph,not server reflection or a request example. Required/repeated/map/oneof reflect descriptors,not complete ProtoJSON validation/presence/default/Any/extensions semantics. No values/comments/default literals/options,network,code execution or automatic request replacement.100messages/2500fields/100enumtypes/1000values per enum."
      );
    out.set("messages", messages);
    out.set("enums", enums);
    return out;
  }

  static URI endpoint(String value) {
    URI uri = Json.url(value, false);
    Json.require(
      uri.getRawQuery() == null && (uri.getRawPath().isEmpty() || uri.getRawPath().equals("/")),
      "gRPC endpoint must be http(s)://host:port without path/query/credentials"
    );
    Json.require(
      uri.getScheme().equals("https") || Assistant.local(uri),
      "Remote gRPC requires HTTPS/TLS"
    );
    return uri;
  }

  static JsonFormat.TypeRegistry registry(Schema schema) {
    var builder = JsonFormat.TypeRegistry.newBuilder();
    for (var file : schema.files.values()) for (var msg : file.getMessageTypes()) builder.add(msg);
    return builder.build();
  }

  synchronized JsonNode prepare(JsonNode args) throws Exception {
    Json.require(!busy.get(), "gRPC call active");
    review = null;
    reviewedBearer = "";
    reflection.decline();
    Json.fields(
      args,
      Set.of("descriptor", "endpoint", "method", "message", "useBearer"),
      "gRPC call"
    );
    String descriptor = Json.text(args, "descriptor"),
      url = Json.text(args, "endpoint"),
      methodName = Json.text(args, "method"),
      json = Json.text(args, "message");
    Json.require(
      !args.has("useBearer") || args.path("useBearer").isBoolean(),
      "Invalid bearer flag"
    );
    boolean useBearer = args.path("useBearer").asBoolean();
    String bearer = useBearer ? engine.secrets.getOrDefault("grpc:bearer", "") : "";
    Json.require(
      !useBearer ||
        (!bearer.isEmpty() &&
          bearer.length() <= 8192 &&
          bearer.chars().allMatch(c -> c >= 33 && c <= 126)),
      "Enter ASCII session bearer1..8192"
    );
    reviewedBearer = bearer;
    endpoint(url);
    Json.require(
      json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 65536,
      "gRPC JSON input exceeds64KB"
    );
    Schema schema = schema(descriptor);
    var method = schema.methods.get(methodName);
    Json.require(method != null, "Choose a descriptor method");
    if (method.isClientStreaming()) {
      JsonNode batch = SchemaCheck.parse(json);
      Json.require(
        batch.isArray() && batch.size() > 0 && batch.size() <= 100,
        "Client stream needs JSON array of1..100messages"
      );
      for (JsonNode item : batch) {
        Json.require(item.isObject(), "Each stream message must be object");
        var message = DynamicMessage.newBuilder(method.getInputType());
        JsonFormat.parser().usingTypeRegistry(registry(schema)).merge(item.toString(), message);
        Json.require(
          message.isInitialized() && message.build().getSerializedSize() <= 65536,
          "Stream message invalid/exceeds64KB"
        );
      }
    } else {
      var message = DynamicMessage.newBuilder(method.getInputType());
      JsonFormat.parser().usingTypeRegistry(registry(schema)).merge(json, message);
      Json.require(
        message.isInitialized() && message.build().getSerializedSize() <= 65536,
        "gRPC request missingrequiredfields/exceeds64KB"
      );
    }
    review = Json.obj()
      .put("id", UUID.randomUUID().toString())
      .put("expiresAt", System.currentTimeMillis() + 120000)
      .put("endpoint", url)
      .put("method", methodName)
      .put("useBearer", useBearer)
      .put(
        "credential",
        useBearer
          ? "Session bearer sent in authorization metadata to exact endpoint;value hidden. Plain localhost can read it."
          : "No credentials"
      )
      .put("clientStreaming", method.isClientStreaming())
      .put("serverStreaming", method.isServerStreaming())
      .put("message", json)
      .put("descriptor", descriptor)
      .put(
        "effect",
        "One " +
          (method.isClientStreaming()
            ? method.isServerStreaming()
              ? "bidirectional batch"
              : "client-streaming batch"
            : method.isServerStreaming()
              ? "server-streaming"
              : "unary") +
          " gRPC call may change data/incur costs. Descriptor+JSON encoded locally;only selected protobuf request sent. 15sdeadline/100messages/2MBaggregateJSON. Stream limit/cancel/error is incomplete,never success. Client streams send the entire reviewed batch then half-close;not interactive. No custom metadata/reflection/retry."
      );
    ObjectNode visible = review.deepCopy();
    visible.remove("descriptor");
    visible.put("descriptorBytes", Base64.getDecoder().decode(descriptor).length);
    return visible;
  }

  synchronized void decline() {
    review = null;
    reviewedBearer = "";
    reflection.decline();
  }

  void cancel() {
    cancelled = true;
    ManagedChannel c = channel;
    if (c != null) c.shutdownNow();
  }

  JsonNode send(JsonNode args) throws Exception {
    Json.require(busy.compareAndSet(false, true), "gRPC call active");
    cancelled = false;
    try {
      ObjectNode snap;
      String bearer;
      synchronized (this) {
        Json.require(
          review != null &&
            Json.text(args, "id").equals(Json.text(review, "id")) &&
            review.path("expiresAt").asLong() > System.currentTimeMillis() &&
            args.path("approved").asBoolean(),
          "gRPC exactreview missing/expired/declined"
        );
        snap = review;
        bearer = reviewedBearer;
        reviewedBearer = "";
        review = null;
        Json.require(
          bearer.equals(
            snap.path("useBearer").asBoolean() ? engine.secrets.getOrDefault("grpc:bearer", "") : ""
          ),
          "gRPC bearer changed during review. No connection made."
        );
      }
      Json.require(!engine.closed, "Project closed");
      URI uri = endpoint(Json.text(snap, "endpoint"));
      Schema schema = schema(Json.text(snap, "descriptor"));
      var selected = schema.methods.get(Json.text(snap, "method"));
      var input = DynamicMessage.newBuilder(selected.getInputType());
      if (!selected.isClientStreaming()) JsonFormat.parser()
        .usingTypeRegistry(registry(schema))
        .merge(Json.text(snap, "message"), input);
      var method = MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
        .setType(
          selected.isClientStreaming()
            ? selected.isServerStreaming()
              ? MethodDescriptor.MethodType.BIDI_STREAMING
              : MethodDescriptor.MethodType.CLIENT_STREAMING
            : selected.isServerStreaming()
              ? MethodDescriptor.MethodType.SERVER_STREAMING
              : MethodDescriptor.MethodType.UNARY
        )
        .setFullMethodName(Json.text(snap, "method"))
        .setRequestMarshaller(
          ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(selected.getInputType()))
        )
        .setResponseMarshaller(
          ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(selected.getOutputType()))
        )
        .build();
      var builder = io.grpc.netty.shaded.io.grpc.netty.NettyChannelBuilder.forTarget(
        "dns:///" +
          (uri.getHost().contains(":") ? "[" + uri.getHost() + "]" : uri.getHost()) +
          ":" +
          (uri.getPort() == -1 ? (uri.getScheme().equals("https") ? 443 : 80) : uri.getPort())
      )
        .disableRetry()
        .maxInboundMessageSize(2 * 1024 * 1024)
        .maxInboundMetadataSize(16384);
      if (uri.getScheme().equals("http")) builder.usePlaintext();
      else builder.useTransportSecurity();
      ManagedChannel c = builder.build();
      channel = c;
      Json.require(!cancelled && !engine.closed, "Project closed");
      io.grpc.Channel transport = c;
      if (snap.path("useBearer").asBoolean()) {
        Metadata metadata = new Metadata();
        metadata.put(
          Metadata.Key.of("authorization", Metadata.ASCII_STRING_MARSHALLER),
          "Bearer " + bearer
        );
        transport = ClientInterceptors.intercept(
          c,
          io.grpc.stub.MetadataUtils.newAttachHeadersInterceptor(metadata)
        );
      }
      long start = System.nanoTime();
      if (selected.isClientStreaming()) {
        var completed = new CompletableFuture<Void>();
        ArrayNode messages = Json.arr();
        AtomicInteger total = new AtomicInteger();
        var call = transport.newCall(
          method,
          CallOptions.DEFAULT.withDeadlineAfter(15, TimeUnit.SECONDS)
        );
        io.grpc.stub.StreamObserver<DynamicMessage> responses =
          new io.grpc.stub.StreamObserver<>() {
            public void onNext(DynamicMessage value) {
              try {
                String json = JsonFormat.printer().usingTypeRegistry(registry(schema)).print(value);
                synchronized (messages) {
                  Json.require(
                    messages.size() < 100 &&
                      total.addAndGet(
                        json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length
                      ) <=
                        2 * 1024 * 1024,
                    "Client/bidi response limit exceeded;incomplete"
                  );
                  messages.add(json);
                }
              } catch (Exception error) {
                completed.completeExceptionally(error);
                call.cancel("Response limit", null);
              }
            }

            public void onError(Throwable error) {
              completed.completeExceptionally(error);
            }

            public void onCompleted() {
              completed.complete(null);
            }
          };
        var sender = selected.isServerStreaming()
          ? ClientCalls.asyncBidiStreamingCall(call, responses)
          : ClientCalls.asyncClientStreamingCall(call, responses);
        try {
          int sent = 0;
          for (JsonNode item : SchemaCheck.parse(Json.text(snap, "message"))) {
            Json.require(
              !cancelled && !engine.closed && !completed.isDone(),
              "Stream closed before all reviewed messages sent;incomplete"
            );
            var value = DynamicMessage.newBuilder(selected.getInputType());
            JsonFormat.parser().usingTypeRegistry(registry(schema)).merge(item.toString(), value);
            sender.onNext(value.build());
            sent++;
          }
          sender.onCompleted();
          try {
            completed.get(16, TimeUnit.SECONDS);
          } catch (ExecutionException failure) {
            Throwable cause = failure.getCause();
            if (cause instanceof StatusRuntimeException status) throw status;
            throw new IllegalArgumentException(
              "gRPC batch incomplete;response limit/cancellation/error. Partial data discarded;no retry."
            );
          }
          Json.require(!cancelled && !engine.closed, "gRPC batch cancelled;incomplete");
          ObjectNode result = Json.obj()
            .put(
              "kind",
              selected.isServerStreaming()
                ? "descriptor-bidi-batch-grpc-result"
                : "descriptor-client-stream-grpc-result"
            )
            .put("state", "completed")
            .put("sentMessages", sent)
            .put("messageCount", messages.size())
            .put("elapsedMs", TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start))
            .put(
              "note",
              "Reviewed batch sent then half-closed;OK ended within limits. Private response data. Not interactive streaming;no retry/reflection."
            );
          result.set("messages", messages);
          return result;
        } finally {
          call.cancel("Batch finished", null);
        }
      }
      if (selected.isServerStreaming()) {
        var responses = ClientCalls.blockingServerStreamingCall(
          transport,
          method,
          CallOptions.DEFAULT.withDeadlineAfter(15, TimeUnit.SECONDS),
          input.build()
        );
        ArrayNode messages = Json.arr();
        int total = 0;
        while (responses.hasNext()) {
          Json.require(!cancelled && !engine.closed, "gRPC stream cancelled;incomplete");
          Json.require(
            messages.size() < 100,
            "gRPC stream exceeds100messages;incomplete,discarded,no retry"
          );
          String message = JsonFormat.printer()
            .usingTypeRegistry(registry(schema))
            .print(responses.next());
          total += message.getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
          Json.require(
            total <= 2 * 1024 * 1024,
            "gRPC stream aggregateJSON exceeds2MB;incomplete,discarded,no retry"
          );
          messages.add(message);
        }
        Json.require(!cancelled && !engine.closed, "gRPC stream cancelled;incomplete");
        ObjectNode report = Json.obj()
          .put("kind", "descriptor-server-stream-grpc-result")
          .put("state", "completed")
          .put("messageCount", messages.size())
          .put("elapsedMs", TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start))
          .put(
            "note",
            "Complete stream ended with OK within bounds. Private response data;not automatically saved/shared. No retry/reflection. Empty stream may be valid."
          );
        report.set("messages", messages);
        return report;
      }
      DynamicMessage response = ClientCalls.blockingUnaryCall(
        transport,
        method,
        CallOptions.DEFAULT.withDeadlineAfter(15, TimeUnit.SECONDS),
        input.build()
      );
      String output = JsonFormat.printer().usingTypeRegistry(registry(schema)).print(response);
      Json.require(output.length() <= 2 * 1024 * 1024, "gRPC JSON response exceeds2MB");
      return Json.obj()
        .put("kind", "descriptor-unary-grpc-result")
        .put("state", "completed")
        .put("elapsedMs", TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start))
        .put("response", output)
        .put(
          "note",
          "Private response data,not automatically saved/exported/shared. No server reflection or retry."
        );
    } catch (StatusRuntimeException error) {
      return Json.obj()
        .put("state", "grpc-error")
        .put("status", error.getStatus().getCode().name())
        .put(
          "note",
          "No retry. Stream is incomplete if selected;partial data discarded. Server description/metadata omitted to avoid private-value leakage."
        );
    } finally {
      ManagedChannel c = channel;
      channel = null;
      if (c != null) {
        c.shutdownNow();
        c.awaitTermination(2, TimeUnit.SECONDS);
      }
      busy.set(false);
    }
  }
}
