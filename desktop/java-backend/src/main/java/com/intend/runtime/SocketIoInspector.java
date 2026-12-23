package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Engine.IO4 WebSocket-only, Socket.IO5 default namespace, one JSON event. */
final class SocketIoInspector {

  final Engine engine;
  final AtomicBoolean busy = new AtomicBoolean();
  ObjectNode review;
  volatile WebSocket socket;
  volatile CompletableFuture<?> pending;
  volatile boolean cancelled;

  SocketIoInspector(Engine e) {
    engine = e;
  }

  static URI endpoint(String value) {
    URI u = Json.url(value, true);
    Json.require(
      u.getRawQuery() == null && (u.getScheme().equals("wss") || Assistant.local(u)),
      "Socket.IO needs wss outside localhost,no query; path supplied explicitly"
    );
    return URI.create(value + "?EIO=4&transport=websocket");
  }

  synchronized JsonNode prepare(JsonNode args) throws Exception {
    Json.require(!busy.get(), "Socket.IO call active");
    review = null;
    Json.fields(
      args,
      Set.of("endpoint", "event", "arguments", "acknowledgement", "namespace"),
      "Socket.IO event"
    );
    Json.require(
      !args.has("acknowledgement") || args.path("acknowledgement").isBoolean(),
      "Acknowledgement must be boolean"
    );
    boolean ack = args.path("acknowledgement").asBoolean();
    String ns = args.has("namespace") ? Json.text(args, "namespace") : "/";
    Json.require(
      ns.equals("/") ||
        (ns.matches("/[A-Za-z0-9_/-]{1,199}") && !ns.contains("//") && !ns.endsWith("/")),
      "Namespace needs / or literal slash-separated ASCII names,max200chars"
    );
    String prefix = ns.equals("/") ? "" : ns + ",";
    String url = Json.text(args, "endpoint"),
      event = Json.text(args, "event");
    endpoint(url);
    Json.require(
      !event.isBlank() &&
        event.length() <= 200 &&
        !Set.of(
          "connect",
          "connect_error",
          "disconnect",
          "disconnecting",
          "newListener",
          "removeListener"
        ).contains(event),
      "Use nonreserved event1..200chars"
    );
    JsonNode arguments = args.path("arguments");
    Json.require(
      arguments.isArray() &&
        arguments.size() <= 32 &&
        Json.M.writeValueAsBytes(arguments).length <= 65536,
      "Arguments must be JSON array,max32items/64KB"
    );
    ArrayNode packet = Json.arr().add(event);
    for (JsonNode value : arguments) packet.add(value.deepCopy());
    review = Json.obj()
      .put("id", UUID.randomUUID().toString())
      .put("expiresAt", System.currentTimeMillis() + 120000)
      .put("endpoint", url)
      .put("event", event)
      .put("namespace", ns)
      .put("acknowledgement", ack)
      .put("packet", "42" + prefix + (ack ? "1" : "") + Json.M.writeValueAsString(packet))
      .put(
        "effect",
        "One Socket.IO5 selected-namespace JSON event after Engine.IO4 WebSocket handshake. Optional matching acknowledgement ID1,array64KB/32items within5seconds after event write. Timeout/error means acceptance unknown,do not assume safe resend. Acknowledgement is untrusted server data,not business success proof. May change data/incur costs. No auth/polling/reconnect/binary/listener. Namespace is part of the exact packet and may route to different recipients."
      );
    review.set("arguments", arguments.deepCopy());
    return review.deepCopy();
  }

  synchronized void decline() {
    review = null;
  }

  void cancel() {
    cancelled = true;
    var p = pending;
    if (p != null) p.cancel(true);
    var s = socket;
    if (s != null) s.abort();
  }

  JsonNode send(JsonNode args) throws Exception {
    Json.require(busy.compareAndSet(false, true), "Socket.IO call active");
    cancelled = false;
    CompletableFuture<Void> connected = new CompletableFuture<>();
    CompletableFuture<JsonNode> ack = new CompletableFuture<>();
    try {
      ObjectNode snap;
      synchronized (this) {
        Json.require(
          review != null &&
            Json.text(args, "id").equals(Json.text(review, "id")) &&
            review.path("expiresAt").asLong() > System.currentTimeMillis() &&
            args.path("approved").asBoolean(),
          "Socket.IOreview missing/expired/declined"
        );
        snap = review;
        review = null;
      }
      String ns = Json.text(snap, "namespace"),
        prefix = ns.equals("/") ? "" : ns + ",";
      var opening = engine.http
        .newWebSocketBuilder()
        .connectTimeout(Duration.ofSeconds(5))
        .buildAsync(
          endpoint(Json.text(snap, "endpoint")),
          new WebSocket.Listener() {
            StringBuilder text = new StringBuilder();
            int stage;

            public void onOpen(WebSocket s) {
              socket = s;
              if (cancelled || engine.closed) {
                s.abort();
                connected.completeExceptionally(new IllegalArgumentException("Cancelled"));
                return;
              }
              s.request(1);
            }

            public CompletionStage<?> onText(WebSocket s, CharSequence data, boolean last) {
              try {
                text.append(data);
                Json.require(text.length() <= 65536, "Socket.IO handshake exceeds64KB");
                if (last) {
                  String value = text.toString();
                  text.setLength(0);
                  if (value.equals("2")) {
                    s.sendText("3", true);
                  } else if (stage == 0) {
                    Json.require(value.startsWith("0"), "Engine.IO open required");
                    JsonNode hello = SchemaCheck.parse(value.substring(1));
                    Json.require(
                      hello.isObject() &&
                        !Json.text(hello, "sid").isEmpty() &&
                        hello.path("pingInterval").asLong() > 0 &&
                        hello.path("pingTimeout").asLong() > 0,
                      "Invalid Engine.IO handshake"
                    );
                    stage = 1;
                    s.sendText("40" + prefix, true);
                  } else if (stage == 1) {
                    Json.require(
                      value.startsWith("40" + prefix),
                      "Selected namespace refused/mismatch"
                    );
                    JsonNode welcome = SchemaCheck.parse(value.substring(2 + prefix.length()));
                    Json.require(
                      welcome.isObject() && !Json.text(welcome, "sid").isEmpty(),
                      "Namespace session ID required"
                    );
                    stage = 2;
                    connected.complete(null);
                  } else if (stage == 2 && value.startsWith("43")) {
                    Json.require(
                      value.startsWith("43" + prefix + "1["),
                      "Acknowledgement ID/array mismatch;event acceptance unknown"
                    );
                    JsonNode reply = SchemaCheck.parse(value.substring(3 + prefix.length()));
                    Json.require(
                      reply.isArray() &&
                        reply.size() <= 32 &&
                        Json.M.writeValueAsBytes(reply).length <= 65536,
                      "Acknowledgement exceeds32items/64KB"
                    );
                    Json.require(ack.complete(reply), "Duplicate acknowledgement");
                  } else if (stage == 2) {
                    throw new IllegalArgumentException(
                      "Unexpected Socket.IO packet;event acceptance unknown"
                    );
                  }
                }
                s.request(1);
              } catch (Exception error) {
                connected.completeExceptionally(error);
                ack.completeExceptionally(error);
                s.abort();
              }
              return null;
            }

            public CompletionStage<?> onBinary(
              WebSocket s,
              java.nio.ByteBuffer data,
              boolean last
            ) {
              connected.completeExceptionally(
                new IllegalArgumentException("Binary Socket.IO unsupported")
              );
              ack.completeExceptionally(
                new IllegalArgumentException(
                  "Binary acknowledgement unsupported;event acceptance unknown"
                )
              );
              s.abort();
              return null;
            }

            public CompletionStage<?> onClose(WebSocket s, int code, String reason) {
              connected.completeExceptionally(
                new IllegalArgumentException("Socket.IO closed before event")
              );
              ack.completeExceptionally(
                new IllegalArgumentException("Connection closed;event acceptance unknown")
              );
              return null;
            }

            public void onError(WebSocket s, Throwable error) {
              connected.completeExceptionally(
                new IllegalArgumentException("Socket.IO connection failed")
              );
              ack.completeExceptionally(
                new IllegalArgumentException("Socket.IO connection failed;event acceptance unknown")
              );
            }
          }
        );
      pending = opening;
      socket = opening.get(5, TimeUnit.SECONDS);
      connected.get(5, TimeUnit.SECONDS);
      Json.require(!cancelled && !engine.closed, "Socket.IO cancelled");
      socket.sendText(Json.text(snap, "packet"), true).get(3, TimeUnit.SECONDS);
      JsonNode acknowledgement = null;
      if (snap.path("acknowledgement").asBoolean()) {
        try {
          pending = ack;
          acknowledgement = ack.get(5, TimeUnit.SECONDS);
          Json.require(!cancelled && !engine.closed, "Cancelled");
        } catch (Exception error) {
          throw new IllegalArgumentException(
            "No valid matching acknowledgement within5seconds. Event acceptance unknown;manual resend may duplicate effects. No automatic retry."
          );
        }
      }
      socket.sendText("41" + prefix, true).get(2, TimeUnit.SECONDS);
      if (acknowledgement != null) {
        ObjectNode result = Json.obj()
          .put("state", "acknowledgement-received")
          .put(
            "note",
            "Matching ID1 acknowledgement from server,not business success proof. Untrusted arguments shown only here,not saved or model context. No retry."
          );
        result.set("arguments", acknowledgement);
        return result;
      }
      return Json.obj()
        .put("state", "event-written-not-acknowledged")
        .put("kind", "socketio5-engineio4-selected-json-event")
        .put(
          "note",
          "Event written after namespace connected. No acknowledgement requested;execution/delivery not proven. Connection closed,no reconnect. Values not retained in report."
        );
    } finally {
      cancel();
      socket = null;
      pending = null;
      busy.set(false);
    }
  }
}
