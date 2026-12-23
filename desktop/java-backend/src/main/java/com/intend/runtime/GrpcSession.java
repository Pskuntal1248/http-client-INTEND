package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.google.protobuf.*;
import com.google.protobuf.util.JsonFormat;
import io.grpc.*;
import io.grpc.netty.shaded.io.grpc.netty.NettyChannelBuilder;
import io.grpc.protobuf.ProtoUtils;
import io.grpc.stub.*;
import java.net.URI;
import java.util.*;
import java.util.concurrent.*;

/** Local descriptor and JSON, including bounded client/bidi batches and explicit interactive streams. No reflection or remote schema fetch. */
final class GrpcSession {

  final Engine engine;
  final Engine.Run run;
  volatile ManagedChannel channel;
  volatile ClientCall<DynamicMessage, DynamicMessage> call;
  final CompletableFuture<Void> done = new CompletableFuture<>();

  GrpcSession(Engine e, Engine.Run r) {
    engine = e;
    run = r;
  }

  final Object senderLock = new Object();
  StreamObserver<DynamicMessage> sender;
  Descriptors.Descriptor inputType;
  JsonFormat.TypeRegistry typeRegistry;
  boolean halfClosed, interactive;
  int sentMessages, sentBytes;
  JsonNode assertions = Json.arr();

  void send(String raw) throws Exception {
    synchronized (senderLock) {
      run.check();
      Json.require(
        interactive && sender != null && !halfClosed && !done.isDone(),
        "No writable interactive gRPC stream"
      );
      JsonNode action = Json.parse(raw);
      Json.fields(action, Set.of("message", "halfClose"), "gRPC interactive action");
      if (action.has("halfClose")) {
        Json.require(
          action.size() == 1 &&
            action.path("halfClose").isBoolean() &&
            action.path("halfClose").asBoolean(),
          "Use {halfClose:true} alone"
        );
        halfClosed = true;
        sender.onCompleted();
        synchronized (run) {
          run.value.put("grpcWriteState", "half-closed");
        }
        return;
      }
      Json.require(
        action.size() == 1 && action.path("message").isObject(),
        "Use {message:{...}} for one literal ProtoJSON message"
      );
      var builder = DynamicMessage.newBuilder(inputType);
      try {
        JsonFormat.parser()
          .usingTypeRegistry(typeRegistry)
          .merge(action.path("message").toString(), builder);
      } catch (InvalidProtocolBufferException invalid) {
        throw new IllegalArgumentException(
          "Invalid gRPC message for local descriptor (unknown type/field or invalid ProtoJSON). No message sent."
        );
      }
      DynamicMessage value = builder.build();
      Json.require(
        sentMessages < 100 && sentBytes + value.getSerializedSize() <= 1024 * 1024,
        "Interactive gRPC input bound100messages/1MB"
      );
      sender.onNext(value);
      sentMessages++;
      sentBytes += value.getSerializedSize();
      synchronized (run) {
        run.value.put("grpcSentMessages", sentMessages);
      }
    }
  }

  void cancel() {
    synchronized (run) {
      if (run.cancelled.get()) run.value.set(
        "tests",
        evaluate(assertions, null, "", 0, true, false, run.value)
      );
    }
    ClientCall<?, ?> c = call;
    if (c != null) c.cancel("Cancelled by user", null);
    done.complete(null);
    ManagedChannel ch = channel;
    if (ch != null) ch.shutdownNow();
  }

  void execute(
    JsonNode request,
    Map<String, String> vars,
    Map<String, String> secrets
  ) throws Exception {
    assertions = request.path("assertions").deepCopy();
    long started = System.nanoTime();
    URI u;
    try {
      u = URI.create(Json.interpolate(Json.text(request, "url"), vars));
    } catch (Exception e) {
      throw new IllegalArgumentException("Invalid gRPC URL");
    }
    Json.require(
      Set.of("grpc", "grpcs").contains(u.getScheme()) &&
        u.getHost() != null &&
        u.getUserInfo() == null &&
        u.getQuery() == null &&
        u.getFragment() == null &&
        (u.getPath() == null || u.getPath().isEmpty()) &&
        u.getPort() > 0 &&
        u.getPort() <= 65535,
      "Use grpc://host:port or grpcs://host:port without path, credentials or query"
    );
    Json.require(request.path("params").isEmpty(), "gRPC does not support HTTP query rows");
    JsonNode config = Json.parse(Json.text(request, "body"));
    Json.fields(
      config,
      Set.of("descriptorSet", "service", "method", "message", "interactive", "captureMetadata"),
      "gRPC configuration"
    );
    for (String key : List.of("descriptorSet", "service", "method"))
      Json.require(config.path(key).isTextual(), "gRPC " + key + " must be text");
    byte[] bytes;
    try {
      bytes = Base64.getDecoder().decode(Json.text(config, "descriptorSet"));
    } catch (Exception e) {
      throw new IllegalArgumentException(
        "gRPC descriptorSet must be base64 FileDescriptorSet bytes"
      );
    }
    Json.require(
      bytes.length > 0 && bytes.length <= 1024 * 1024,
      "gRPC descriptor set limit is1MB"
    );
    var files = descriptors(DescriptorProtos.FileDescriptorSet.parseFrom(bytes));
    typeRegistry = registry(files);
    Descriptors.ServiceDescriptor service = null;
    String serviceName = Json.text(config, "service"),
      methodName = Json.text(config, "method");
    Json.require(
      serviceName.length() <= 500 && methodName.length() <= 200,
      "gRPC method name too long"
    );
    for (var file : files.values())
      for (var s : file.getServices())
        if (s.getFullName().equals(serviceName)) {
          Json.require(service == null, "Ambiguous gRPC service");
          service = s;
        }
    Json.require(service != null, "gRPC service not found in descriptor set");
    var method = service.findMethodByName(methodName);
    Json.require(method != null, "gRPC method not found");
    Json.require(
      !config.has("captureMetadata") || config.path("captureMetadata").isBoolean(),
      "gRPC captureMetadata must be Boolean"
    );
    Json.require(
      !config.has("interactive") || config.path("interactive").isBoolean(),
      "gRPC interactive must be Boolean"
    );
    interactive = config.path("interactive").asBoolean(false);
    Json.require(
      !interactive || method.isClientStreaming(),
      "Interactive mode requires a client/bidi method"
    );
    inputType = method.getInputType();
    JsonNode payload = config.path("message");
    Json.require(
      method.isClientStreaming()
        ? payload.isArray() && (interactive || payload.size() > 0) && payload.size() <= 100
        : payload.isObject(),
      "gRPC client/bidi message must be array1..100objects;unary/server message must be object"
    );
    List<DynamicMessage> inputs = new ArrayList<>();
    int inputBytes = 0;
    Iterable<JsonNode> records = method.isClientStreaming() ? payload : List.of(payload);
    for (JsonNode item : records) {
      Json.require(item.isObject(), "gRPC batch item must be object");
      DynamicMessage.Builder input = DynamicMessage.newBuilder(method.getInputType());
      JsonFormat.parser()
        .usingTypeRegistry(typeRegistry)
        .merge(Json.M.writeValueAsString(VariableTemplates.expand(item, vars)), input);
      DynamicMessage value = input.build();
      inputBytes += value.getSerializedSize();
      Json.require(inputBytes <= 1024 * 1024, "gRPC request aggregate limit is1MB");
      inputs.add(value);
    }
    DynamicMessage message = inputs.isEmpty() ? null : inputs.get(0);
    Metadata metadata = new Metadata();
    int count = 0;
    for (JsonNode h : request.path("headers")) {
      if (!h.path("enabled").asBoolean()) continue;
      String key = Json.text(h, "key").toLowerCase(Locale.ROOT);
      Json.require(
        key.matches("[0-9a-z_.-]+") &&
          !key.startsWith("grpc-") &&
          !Set.of("content-type", "te", "user-agent").contains(key),
        "Unsupported gRPC metadata name"
      );
      String value = Json.interpolate(
        h.path("secret").asBoolean() || Json.sensitive(key)
          ? secrets.getOrDefault(
              "request:" + Json.text(request, "id") + ":header:" + Json.text(h, "key"),
              ""
            )
          : Json.text(h, "value"),
        vars
      );
      if (key.endsWith("-bin")) {
        byte[] decoded = binaryMetadata(value);
        count += key.length() + decoded.length;
        Json.require(count <= 65536, "gRPC metadata exceeds64KB");
        metadata.put(Metadata.Key.of(key, Metadata.BINARY_BYTE_MARSHALLER), decoded);
      } else {
        Json.require(
          value.chars().allMatch(c -> c >= 32 && c <= 126),
          "gRPC metadata values must be printable ASCII"
        );
        count += key.length() + value.length();
        Json.require(count <= 65536, "gRPC metadata exceeds64KB");
        metadata.put(Metadata.Key.of(key, Metadata.ASCII_STRING_MARSHALLER), value);
      }
    }
    String kind = Json.text(request.path("auth"), "kind");
    Json.require(
      Set.of("none", "", "bearer", "basic", "apiKey").contains(kind),
      "gRPC supports Basic/Bearer/header API key only"
    );
    if (!kind.isEmpty() && !kind.equals("none")) {
      String secret = Json.interpolate(
        secrets.getOrDefault("request:" + Json.text(request, "id") + ":auth", ""),
        vars
      );
      Json.require(!secret.isEmpty(), "Enter gRPC authentication secret");
      String key = kind.equals("apiKey")
        ? Json.text(request.path("auth"), "headerName")
        : "authorization";
      if (key.isBlank()) key = "x-api-key";
      key = key.toLowerCase(Locale.ROOT);
      Json.require(
        key.matches("[0-9a-z_.-]+") &&
          !key.endsWith("-bin") &&
          !key.startsWith("grpc-") &&
          !Set.of("content-type", "te", "user-agent").contains(key),
        "Invalid gRPC auth metadata name"
      );
      String value = kind.equals("basic")
        ? "Basic " +
          Base64.getEncoder().encodeToString(
            (
              Json.interpolate(Json.text(request.path("auth"), "username"), vars) +
              ":" +
              secret
            ).getBytes(java.nio.charset.StandardCharsets.UTF_8)
          )
        : kind.equals("bearer")
          ? "Bearer " + secret
          : secret;
      Json.require(
        value.length() <= 65536 && value.chars().allMatch(c -> c >= 32 && c <= 126),
        "Invalid gRPC auth metadata value"
      );
      metadata.removeAll(Metadata.Key.of(key, Metadata.ASCII_STRING_MARSHALLER));
      metadata.put(Metadata.Key.of(key, Metadata.ASCII_STRING_MARSHALLER), value);
    }
    var descriptor = MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
      .setType(
        method.isClientStreaming()
          ? method.isServerStreaming()
            ? MethodDescriptor.MethodType.BIDI_STREAMING
            : MethodDescriptor.MethodType.CLIENT_STREAMING
          : method.isServerStreaming()
            ? MethodDescriptor.MethodType.SERVER_STREAMING
            : MethodDescriptor.MethodType.UNARY
      )
      .setFullMethodName(MethodDescriptor.generateFullMethodName(serviceName, methodName))
      .setRequestMarshaller(
        ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(method.getInputType()))
      )
      .setResponseMarshaller(
        ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(method.getOutputType()))
      )
      .build();
    run.check();
    NettyChannelBuilder builder = NettyChannelBuilder.forAddress(u.getHost(), u.getPort())
      .disableRetry()
      .maxInboundMessageSize(Json.LIMIT)
      .maxInboundMetadataSize(65536);
    if (u.getScheme().equals("grpc")) builder.usePlaintext();
    else builder.useTransportSecurity();
    channel = builder.build();
    try {
      run.check();
      Channel authenticated = ClientInterceptors.intercept(
        channel,
        MetadataUtils.newAttachHeadersInterceptor(metadata)
      );
      if (config.path("captureMetadata").asBoolean(false)) authenticated =
        ClientInterceptors.intercept(
          authenticated,
          new ClientInterceptor() {
            public <Q, S> ClientCall<Q, S> interceptCall(
              MethodDescriptor<Q, S> method,
              CallOptions options,
              Channel next
            ) {
              return new ForwardingClientCall.SimpleForwardingClientCall<Q, S>(
                next.newCall(method, options)
              ) {
                public void start(ClientCall.Listener<S> listener, Metadata headers) {
                  super.start(
                    new ForwardingClientCallListener.SimpleForwardingClientCallListener<S>(
                      listener
                    ) {
                      public void onHeaders(Metadata metadata) {
                        captureMetadata(metadata, "headers");
                        super.onHeaders(metadata);
                      }

                      public void onClose(Status status, Metadata trailers) {
                        captureMetadata(trailers, "grpcTrailers");
                        super.onClose(status, trailers);
                      }
                    },
                    headers
                  );
                }
              };
            }
          }
        );
      call = authenticated.newCall(
        descriptor,
        CallOptions.DEFAULT.withDeadlineAfter(
          method.isServerStreaming() || interactive ? 300 : 30,
          TimeUnit.SECONDS
        )
      );
      run.check();
      synchronized (run) {
        run.check();
        run.value.put("state", "running").put("grpcStatus", "PENDING");
      }
      StreamObserver<DynamicMessage> observer = new StreamObserver<>() {
        public void onNext(DynamicMessage value) {
          try {
            String json = JsonFormat.printer()
              .usingTypeRegistry(typeRegistry)
              .includingDefaultValueFields()
              .print(value);
            if (method.isServerStreaming()) {
              if (method.isClientStreaming()) Json.require(
                run.snapshot().path("events").size() < 100,
                "Bidi response exceeds100messages;incomplete"
              );
              run.event(json);
            } else synchronized (run) {
              run.check();
              Json.require(
                json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= Json.LIMIT,
                "gRPC response exceeds2MB"
              );
              run.value
                .put("body", json)
                .put("bytes", json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length);
            }
          } catch (Exception e) {
            done.completeExceptionally(e);
            ClientCall<?, ?> c = call;
            if (c != null) c.cancel("Response preview limit or cancellation", null);
          }
        }

        public void onError(Throwable t) {
          synchronized (run) {
            run.value.put("grpcStatus", Status.fromThrowable(t).getCode().name());
            run.value.set(
              "tests",
              evaluate(
                assertions,
                Status.fromThrowable(t),
                "",
                TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started),
                method.isServerStreaming(),
                !run.cancelled.get() && !done.isCompletedExceptionally(),
                run.value
              )
            );
          }
          done.completeExceptionally(
            new IllegalArgumentException(
              "gRPC status " +
                Status.fromThrowable(t).getCode().name() +
                ". No automatic retry performed."
            )
          );
        }

        public void onCompleted() {
          try {
            synchronized (run) {
              if (!run.cancelled.get() && !done.isCompletedExceptionally()) {
                if (method.isClientStreaming() && !interactive) (
                  (com.fasterxml.jackson.databind.node.ArrayNode) run.value.path("warnings")
                ).add(
                  "Client/bidi batch sent then half-closed, not interactive. Message data is saved in request body; review exports. Partial messages after error/cancel are not a complete stream."
                );
                run.value.put("status", 200).put("grpcStatus", "OK (0)");
                ((com.fasterxml.jackson.databind.node.ArrayNode) run.value.path("warnings")).add(
                  "gRPC OK (code0). grpcStatus assertions check final RPC code/name directly. Legacy status target uses local200 mapping only for unary/client OK;it is not HTTP."
                );
                run.value.set(
                  "tests",
                  evaluate(
                    assertions,
                    Status.OK,
                    run.value.path("body").asText(),
                    TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started),
                    method.isServerStreaming(),
                    true,
                    run.value
                  )
                );
                if (
                  method.isServerStreaming() &&
                  (!request.path("assertions").isEmpty() || !request.path("captures").isEmpty())
                ) ((com.fasterxml.jackson.databind.node.ArrayNode) run.value.path("warnings")).add(
                  "Server/bidi: grpcMessages checks complete ordered response array;grpcStatus checks final code;grpcHeader/grpcTrailer need opt-in capture. Legacy single-body assertions/captures unsupported. Partial output never qualifies."
                );
              }
            }
            if (!method.isServerStreaming()) engine.capture(
              run,
              request,
              run.snapshot().path("body").asText()
            );
            done.complete(null);
          } catch (Exception e) {
            done.completeExceptionally(e);
          }
        }
      };
      if (method.isClientStreaming()) {
        StreamObserver<DynamicMessage> requestSender = method.isServerStreaming()
          ? ClientCalls.asyncBidiStreamingCall(call, observer)
          : ClientCalls.asyncClientStreamingCall(call, observer);
        for (DynamicMessage input : inputs) {
          run.check();
          Json.require(!done.isDone(), "Stream closed before complete batch sent");
          requestSender.onNext(input);
          sentMessages++;
          sentBytes += input.getSerializedSize();
        }
        synchronized (senderLock) {
          sender = requestSender;
          if (!interactive) {
            halfClosed = true;
            requestSender.onCompleted();
          } else {
            synchronized (run) {
              run.value.put("grpcWriteState", "open").put("grpcSentMessages", sentMessages);
              ((com.fasterxml.jackson.databind.node.ArrayNode) run.value.path("warnings")).add(
                "Interactive client/bidi stream. Manual literal messages,100messages/1MB input;half-close explicitly. Partial responses on cancel/error are incomplete. Composer values are session-only;initial message array remains saved. No retry/reconnect."
              );
            }
          }
        }
      } else if (method.isServerStreaming()) ClientCalls.asyncServerStreamingCall(
        call,
        message,
        observer
      );
      else ClientCalls.asyncUnaryCall(call, message, observer);
      done.get(301, TimeUnit.SECONDS);
    } finally {
      if (call != null) call.cancel("Session finished", null);
      channel.shutdownNow();
    }
  }

  static com.fasterxml.jackson.databind.node.ArrayNode evaluate(
    JsonNode assertions,
    Status status,
    String body,
    long elapsed,
    boolean stream,
    boolean complete
  ) {
    return evaluate(assertions, status, body, elapsed, stream, complete, Json.obj());
  }

  static com.fasterxml.jackson.databind.node.ArrayNode evaluate(
    JsonNode assertions,
    Status status,
    String body,
    long elapsed,
    boolean stream,
    boolean complete,
    JsonNode snapshot
  ) {
    var tests = Json.arr();
    for (JsonNode assertion : assertions) {
      String target = Json.text(assertion, "target"),
        operator = Json.text(assertion, "operator"),
        expected = Json.text(assertion, "expected");
      if (target.equals("grpcMessages")) {
        var row = (com.fasterxml.jackson.databind.node.ObjectNode) assertion.deepCopy();
        try {
          Json.require(
            stream &&
              complete &&
              status != null &&
              status.isOk() &&
              snapshot.path("events").isArray(),
            "Complete OK server/bidi preview required"
          );
          var messages = Json.arr();
          for (JsonNode item : snapshot.path("events")) {
            Json.require(messages.size() < 2000, "Message count bound");
            messages.add(SchemaCheck.parse(item.asText()));
          }
          Json.require(
            expected.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 65536,
            "Expected bound64KB"
          );
          if (operator.equals("equals")) {
            JsonNode wanted = SchemaCheck.parse(expected);
            Json.require(wanted.isArray(), "Expected ordered JSON array required");
            boolean pass = JsonPathAssertion.equal(wanted, messages, 0, new int[1]);
            row.put("passed", pass);
            row.set(
              "assertionResult",
              Json.obj()
                .put("state", pass ? "passed" : "violated")
                .put("code", "Complete ordered protobuf JSON messages compared")
            );
          } else if (operator.equals("schema")) {
            JsonNode schema = SchemaCheck.parse(expected);
            var checked = SchemaCheck.check(schema, messages);
            row.put("passed", Json.text(checked, "state").equals("passed"));
            row.set("schemaResult", checked);
          } else throw new IllegalArgumentException("grpcMessages supports equals/schema only");
        } catch (Exception invalid) {
          row.put("passed", false);
          row.set(
            "assertionResult",
            Json.obj()
              .put("state", "incomplete")
              .put(
                "code",
                "grpcMessages needs complete OK server/bidi preview and bounded expected array/schema"
              )
          );
        }
        tests.add(row);
      } else if (target.startsWith("grpcHeader:") || target.startsWith("grpcTrailer:")) {
        var row = (com.fasterxml.jackson.databind.node.ObjectNode) assertion.deepCopy();
        boolean header = target.startsWith("grpcHeader:");
        String name = target.substring(header ? 11 : 12);
        boolean valid =
            name.matches("[0-9a-z_.-]+") &&
            !name.startsWith("grpc-") &&
            !Set.of("content-type", "te", "user-agent").contains(name),
          supported = Set.of("equals", "contains", "exists").contains(operator);
        if (
          !valid ||
          !supported ||
          !complete ||
          status == null ||
          !snapshot.path("grpcMetadataCaptured").asBoolean() ||
          snapshot.path("grpcMetadataLimited").asBoolean()
        ) {
          row.put("passed", false);
          row.set(
            "assertionResult",
            Json.obj()
              .put("state", "incomplete")
              .put(
                "code",
                "Metadata check needs final status,explicit complete capture and supported lowercase custom name/operator"
              )
          );
        } else {
          JsonNode found = null;
          for (JsonNode item : snapshot.path(header ? "headers" : "grpcTrailers"))
            if (Json.text(item, "key").equals(name)) {
              found = item;
              break;
            }
          String value = found == null ? "" : Json.text(found, "value");
          boolean pass =
            found != null &&
            switch (operator) {
              case "exists" -> true;
              case "equals" -> value.equals(expected);
              default -> value.contains(expected);
            };
          row.put("passed", pass);
          row.set(
            "assertionResult",
            Json.obj()
              .put("state", pass ? "passed" : "violated")
              .put(
                "code",
                "First captured custom " +
                  (header ? "header" : "trailer") +
                  " value checked;binary is base64"
              )
          );
        }
        tests.add(row);
      } else if (target.equals("grpcStatus")) {
        var row = (com.fasterxml.jackson.databind.node.ObjectNode) assertion.deepCopy();
        boolean supported = Set.of("equals", "exists").contains(operator);
        if (status == null || !complete || !supported) {
          row.put("passed", false);
          row.set(
            "assertionResult",
            Json.obj()
              .put("state", "incomplete")
              .put(
                "code",
                supported
                  ? "Final RPC status not established"
                  : "grpcStatus supports equals/exists only"
              )
          );
        } else {
          String name = status.getCode().name(),
            number = Integer.toString(status.getCode().value());
          boolean pass =
            operator.equals("exists") || expected.equals(name) || expected.equals(number);
          row.put("passed", pass);
          row.set(
            "assertionResult",
            Json.obj()
              .put("state", pass ? "passed" : "violated")
              .put("code", "Final RPC status " + name + " (" + number + ")")
          );
        }
        tests.add(row);
      } else if (stream || status == null || !complete || !status.isOk()) {
        var row = (com.fasterxml.jackson.databind.node.ObjectNode) assertion.deepCopy();
        row.put("passed", false);
        row.set(
          "assertionResult",
          Json.obj()
            .put("state", "incomplete")
            .put(
              "code",
              "Body/HTTP-mapped assertions unavailable for incomplete/error or server/bidi stream"
            )
        );
        tests.add(row);
      } else tests.addAll(Engine.evaluate(Json.arr().add(assertion), 200, body, elapsed));
    }
    return tests;
  }

  int metadataBytes, metadataRows;
  boolean metadataLimited;

  void captureMetadata(Metadata metadata, String field) {
    synchronized (run) {
      if (run.cancelled.get()) return;
      var rows = Json.arr();
      for (String key : new TreeSet<>(metadata.keys())) {
        if (
          key.startsWith("grpc-") || Set.of("content-type", "te", "user-agent").contains(key)
        ) continue;
        Iterable<?> values = key.endsWith("-bin")
          ? metadata.getAll(Metadata.Key.of(key, Metadata.BINARY_BYTE_MARSHALLER))
          : metadata.getAll(Metadata.Key.of(key, Metadata.ASCII_STRING_MARSHALLER));
        if (values == null) continue;
        for (Object item : values) {
          String value = key.endsWith("-bin")
            ? Base64.getEncoder().encodeToString((byte[]) item)
            : (String) item;
          int size =
            key.getBytes(java.nio.charset.StandardCharsets.UTF_8).length +
            value.getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
          if (metadataRows >= 100 || metadataBytes + size > 65536) {
            metadataLimited = true;
            break;
          }
          metadataRows++;
          metadataBytes += size;
          rows.add(Json.pair(key, value));
        }
        if (metadataLimited) break;
      }
      run.value.set(field, rows);
      run.value
        .put("grpcMetadataCaptured", true)
        .put("grpcMetadataBytes", metadataBytes)
        .put("grpcMetadataLimited", metadataLimited);
      if (metadataLimited) (
        (com.fasterxml.jackson.databind.node.ArrayNode) run.value.path("warnings")
      ).add(
        "gRPC metadata preview incomplete:100rows/64KB combined headers+trailers. RPC status does not prove metadata preview complete."
      );
    }
  }

  static byte[] binaryMetadata(String value) {
    Json.require(
      value.length() <= 87384 && value.matches("[A-Za-z0-9+/]*={0,2}"),
      "gRPC -bin value must be standard base64 without whitespace (64KB decoded limit)"
    );
    byte[] decoded;
    try {
      decoded = Base64.getDecoder().decode(value);
    } catch (Exception error) {
      throw new IllegalArgumentException("Invalid gRPC binary metadata base64");
    }
    Json.require(decoded.length <= 65536, "gRPC binary metadata exceeds64KB");
    String canonical = Base64.getEncoder().withoutPadding().encodeToString(decoded);
    Json.require(
      value.replace("=", "").equals(canonical) &&
        (!value.contains("=") || value.equals(Base64.getEncoder().encodeToString(decoded))),
      "Noncanonical gRPC binary metadata base64"
    );
    return decoded;
  }

  static JsonFormat.TypeRegistry registry(Map<String, Descriptors.FileDescriptor> files) {
    var registry = JsonFormat.TypeRegistry.newBuilder();
    for (var file : files.values())
      for (var message : file.getMessageTypes()) registry.add(message);
    return registry.build();
  }

  static Map<String, Descriptors.FileDescriptor> descriptors(
    DescriptorProtos.FileDescriptorSet set
  ) throws Exception {
    Json.require(
      set.getFileCount() > 0 && set.getFileCount() <= 100,
      "gRPC descriptor set needs1-100 files"
    );
    Map<String, DescriptorProtos.FileDescriptorProto> pending = new LinkedHashMap<>();
    for (var file : set.getFileList()) {
      Json.require(
        !file.getName().isEmpty() && pending.putIfAbsent(file.getName(), file) == null,
        "Duplicate or unnamed gRPC descriptor file"
      );
    }
    Map<String, Descriptors.FileDescriptor> ready = new LinkedHashMap<>();
    for (int depth = 0; !pending.isEmpty() && depth < 100; depth++) {
      boolean progress = false;
      for (var iterator = pending.entrySet().iterator(); iterator.hasNext(); ) {
        var entry = iterator.next();
        if (ready.keySet().containsAll(entry.getValue().getDependencyList())) {
          var deps = entry
            .getValue()
            .getDependencyList()
            .stream()
            .map(ready::get)
            .toArray(Descriptors.FileDescriptor[]::new);
          ready.put(entry.getKey(), Descriptors.FileDescriptor.buildFrom(entry.getValue(), deps));
          iterator.remove();
          progress = true;
        }
      }
      Json.require(
        progress,
        "gRPC descriptor imports missing or cyclic. Export with --include_imports."
      );
    }
    Json.require(pending.isEmpty(), "gRPC descriptor dependency limit");
    return ready;
  }
}
