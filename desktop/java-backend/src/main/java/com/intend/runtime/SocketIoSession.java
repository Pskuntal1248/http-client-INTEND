package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import io.socket.client.*;
import java.net.URI;
import java.util.*;
import java.util.concurrent.*;
import okhttp3.OkHttpClient;
import org.json.*;

/** Socket.IO3/4 over WebSocket only. Explicit text/JSON event emit; never reconnects or buffers offline sends. */
final class SocketIoSession {

  final Engine.Run run;
  volatile Socket socket;
  final CompletableFuture<Void> done = new CompletableFuture<>();
  final OkHttpClient transport = new OkHttpClient.Builder()
    .followRedirects(false)
    .followSslRedirects(false)
    .retryOnConnectionFailure(false)
    .connectTimeout(10, TimeUnit.SECONDS)
    .build();

  SocketIoSession(Engine.Run run) {
    this.run = run;
  }

  void execute(
    JsonNode request,
    Map<String, String> vars,
    Map<String, String> secrets
  ) throws Exception {
    URI uri = Json.url(Json.interpolate(Json.text(request, "url"), vars), false);
    Json.require(
      uri.getQuery() == null && uri.getFragment() == null,
      "Socket.IO URL path is namespace; query/fragment unsupported"
    );
    Json.require(
      request.path("headers").isEmpty() && request.path("params").isEmpty(),
      "Socket.IO uses namespace auth only, no HTTP header/parameter rows"
    );
    Json.require(
      Set.of("none", "", "bearer").contains(Json.text(request.path("auth"), "kind")),
      "Socket.IO supports no auth or namespace auth.token from session Bearer secret"
    );
    JsonNode config = Json.parse(
      Json.text(request, "body").isBlank() ? "{}" : Json.text(request, "body")
    );
    Json.fields(config, Set.of("path", "events"), "Socket.IO configuration");
    String path = config.path("path").asText("/socket.io/");
    Json.require(
      path.matches("/[A-Za-z0-9_./-]{1,200}") && !path.contains(".."),
      "Invalid Socket.IO engine path"
    );
    Json.require(
      !config.has("events") ||
        (config.path("events").isArray() && config.path("events").size() <= 100),
      "Socket.IO supports up to100 event names"
    );
    Set<String> events = new HashSet<>();
    for (JsonNode value : config.path("events")) {
      Json.require(value.isTextual(), "Socket.IO event name must be text");
      event(value.asText());
      events.add(value.asText());
    }
    IO.Options options = new IO.Options();
    options.forceNew = true;
    options.multiplex = false;
    options.reconnection = false;
    options.timeout = 10000;
    options.transports = new String[] { "websocket" };
    options.upgrade = false;
    options.path = path;
    options.callFactory = transport;
    options.webSocketFactory = transport;
    if (Json.text(request.path("auth"), "kind").equals("bearer")) {
      String secret = secrets.getOrDefault("request:" + Json.text(request, "id") + ":auth", "");
      Json.require(
        !secret.isEmpty() && secret.length() <= 65536,
        "Enter Socket.IO namespace token"
      );
      options.auth = Map.of("token", secret);
    }
    try {
      run.check();
      socket = IO.socket(uri, options);
      socket.on(Socket.EVENT_CONNECT, args -> {
        try {
          run.check();
          synchronized (run) {
            run.value.put("state", "running").put("protocolState", "Socket.IO connected");
          }
          run.event("Socket.IO connected; WebSocket transport, no reconnect");
        } catch (Exception e) {
          done.completeExceptionally(e);
        }
      });
      socket.on(Socket.EVENT_CONNECT_ERROR, args ->
        done.completeExceptionally(
          new IllegalArgumentException("Socket.IO connection rejected; no reconnect performed")
        )
      );
      socket.on(Socket.EVENT_DISCONNECT, args -> done.complete(null));
      socket.onAnyIncoming(args -> {
        try {
          run.check();
          if (
            args.length == 0 || !(args[0] instanceof String name) || !events.contains(name)
          ) return;
          List<Object> values = new ArrayList<>();
          for (int i = 1; i < args.length; i++) {
            Object value = args[i];
            values.add(
              value instanceof byte[] bytes
                ? "[binary:" + bytes.length + " bytes]"
                : value instanceof Ack
                  ? "[acknowledgement callback omitted]"
                  : value
            );
          }
          run.event("< " + name + " " + values.toString());
        } catch (Exception e) {
          done.completeExceptionally(e);
        }
      });
      socket.connect();
      done.get(300, TimeUnit.SECONDS);
    } finally {
      close();
    }
  }

  static void event(String name) {
    Json.require(
      name.matches("[A-Za-z_][A-Za-z0-9_.:-]{0,99}") &&
        !Set.of(
          "connect",
          "connect_error",
          "disconnect",
          "disconnecting",
          "newListener",
          "removeListener"
        ).contains(name),
      "Invalid or reserved Socket.IO event name"
    );
  }

  void emit(String raw) throws Exception {
    run.check();
    JsonNode value = Json.parse(raw);
    Json.fields(value, Set.of("event", "args"), "Socket.IO emit");
    String name = Json.text(value, "event");
    event(name);
    Json.require(
      value.path("args").isArray() && value.path("args").size() <= 16,
      "Emit needs args array up to16 values"
    );
    Json.require(
      socket != null && socket.connected(),
      "Socket.IO is not connected; no offline buffering"
    );
    Object[] args = new Object[value.path("args").size()];
    for (int i = 0; i < args.length; i++) {
      JsonNode n = value.path("args").get(i);
      args[i] = n.isObject()
        ? new JSONObject(n.toString())
        : n.isArray()
          ? new JSONArray(n.toString())
          : n.isTextual()
            ? n.asText()
            : n.isNull()
              ? JSONObject.NULL
              : n.isBoolean()
                ? n.asBoolean()
                : n.numberValue();
    }
    socket.emit(name, args);
    run.event("> " + name + " " + value.path("args"));
  }

  void cancel() {
    done.complete(null);
    close();
  }

  void close() {
    Socket s = socket;
    if (s != null) {
      s.offAnyIncoming();
      s.off();
      s.disconnect();
    }
    transport.dispatcher().cancelAll();
    transport.connectionPool().evictAll();
    transport.dispatcher().executorService().shutdown();
  }
}
