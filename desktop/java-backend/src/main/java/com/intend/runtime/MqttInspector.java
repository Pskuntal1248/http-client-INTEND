package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.*;
import java.nio.charset.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import javax.net.ssl.*;

/** MQTT3.1.1 clean-session unauthenticated single QoS0 publish. No background connection. */
final class MqttInspector {

  final Engine engine;
  final AtomicBoolean busy = new AtomicBoolean();
  ObjectNode review;
  String reviewedPassword = "";
  volatile java.net.Socket socket;
  volatile boolean cancelled;

  MqttInspector(Engine e) {
    engine = e;
  }

  synchronized JsonNode prepare(JsonNode args) throws Exception {
    Json.require(!busy.get(), "MQTT call active");
    review = null;
    reviewedPassword = "";
    Json.fields(args, Set.of("endpoint", "topic", "payload", "qos", "username"), "MQTT publish");
    String endpoint = Json.text(args, "endpoint"),
      topic = Json.text(args, "topic"),
      payload = Json.text(args, "payload");
    int qos = args.path("qos").asInt(0);
    Json.require(
      (!args.has("qos") || args.path("qos").isIntegralNumber()) && (qos == 0 || qos == 1),
      "MQTT QoS must be0or1"
    );
    String username = Json.text(args, "username");
    Json.require(
      !args.has("username") || args.path("username").isTextual(),
      "Invalid MQTT username"
    );
    Json.require(
      username.getBytes(StandardCharsets.UTF_8).length <= 1024 &&
        username.chars().noneMatch(c -> c == 0 || c < 32),
      "MQTT username bound1024/no controls"
    );
    String password = username.isEmpty()
      ? ""
      : engine.secrets.getOrDefault("mqtt:publish:password", "");
    Json.require(
      password.getBytes(StandardCharsets.UTF_8).length <= 4096 &&
        password.chars().noneMatch(c -> c == 0 || c < 32),
      "MQTT password bound4096/no controls"
    );
    reviewedPassword = password;
    URI uri = endpoint(endpoint);
    Json.require(
      !topic.isEmpty() &&
        topic.getBytes(StandardCharsets.UTF_8).length <= 1024 &&
        !topic.contains("+") &&
        !topic.contains("#") &&
        topic.chars().noneMatch(c -> c == 0 || c < 32),
      "Literal MQTT topic1..1024bytes required,no wildcards"
    );
    Json.require(payload.getBytes(StandardCharsets.UTF_8).length <= 65536, "Payload exceeds64KB");
    review = Json.obj()
      .put("id", UUID.randomUUID().toString())
      .put("expiresAt", System.currentTimeMillis() + 120000)
      .put("endpoint", endpoint)
      .put("topic", topic)
      .put("payload", payload)
      .put("qos", qos)
      .put("username", username)
      .put(
        "credential",
        username.isEmpty()
          ? "No credentials"
          : "Session password sent in CONNECT to this exact broker;value hidden. Username visible above. Local plaintext broker can read credentials."
      )
      .put(
        "effect",
        "One MQTT3.1.1 QoS" +
          qos +
          " publish,retain=false,clean session,no retry/reconnect. Broker/subscribers receive exact topic/payload. " +
          (qos == 0
            ? "QoS0 has no acknowledgement."
            : "Wait for matching broker PUBACK only; subscriber delivery is not proven. Timeout/disconnect after write means unknown broker acceptance. No automatic resend.")
      );
    return review.deepCopy();
  }

  static URI endpoint(String value) {
    URI u;
    try {
      u = URI.create(value);
    } catch (Exception error) {
      throw new IllegalArgumentException("Invalid MQTT endpoint");
    }
    Json.require(
      value.length() <= 8192 &&
        Set.of("mqtt", "mqtts").contains(u.getScheme()) &&
        u.getHost() != null &&
        u.getPort() > 0 &&
        u.getRawUserInfo() == null &&
        u.getRawQuery() == null &&
        u.getRawFragment() == null &&
        (u.getRawPath().isEmpty() || u.getRawPath().equals("/")),
      "Use mqtt(s)://host:port without credentials/path/query"
    );
    Json.require(
      u.getScheme().equals("mqtts") ||
        Set.of("localhost", "127.0.0.1", "::1", "[::1]").contains(u.getHost()),
      "Remote MQTT requires TLS mqtts"
    );
    return u;
  }

  static void utf(DataOutputStream out, String value) throws Exception {
    byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
    Json.require(bytes.length <= 65535, "MQTT string too long");
    out.writeShort(bytes.length);
    out.write(bytes);
  }

  static void packet(OutputStream out, int type, byte[] body) throws Exception {
    out.write(type);
    int remaining = body.length;
    do {
      int digit = remaining % 128;
      remaining /= 128;
      if (remaining > 0) digit |= 128;
      out.write(digit);
    } while (remaining > 0);
    out.write(body);
    out.flush();
  }

  synchronized void decline() {
    review = null;
    reviewedPassword = "";
  }

  void cancel() {
    cancelled = true;
    java.net.Socket s = socket;
    if (s != null) try {
      s.close();
    } catch (Exception ignored) {}
  }

  JsonNode send(JsonNode args) throws Exception {
    Json.require(busy.compareAndSet(false, true), "MQTT call already active");
    cancelled = false;
    ScheduledFuture<?> timeout = null;
    try {
      ObjectNode snap;
      String password;
      synchronized (this) {
        Json.require(
          review != null &&
            Json.text(review, "id").equals(Json.text(args, "id")) &&
            review.path("expiresAt").asLong() > System.currentTimeMillis() &&
            args.path("approved").asBoolean(),
          "Exact MQTT review expired/missing/declined"
        );
        snap = review;
        password = reviewedPassword;
        reviewedPassword = "";
        review = null;
        Json.require(
          password.equals(
            Json.text(snap, "username").isEmpty()
              ? ""
              : engine.secrets.getOrDefault("mqtt:publish:password", "")
          ),
          "MQTT password changed during review. No connection made."
        );
      }
      URI u = endpoint(Json.text(snap, "endpoint"));
      Json.require(!cancelled && !engine.closed, "MQTT cancelled");
      java.net.Socket s = u.getScheme().equals("mqtts")
        ? SSLSocketFactory.getDefault().createSocket()
        : new java.net.Socket();
      socket = s;
      Json.require(!cancelled && !engine.closed, "MQTT cancelled");
      timeout = engine.timer.schedule(this::cancel, 15, TimeUnit.SECONDS);
      s.connect(new InetSocketAddress(u.getHost(), u.getPort()), 5000);
      s.setSoTimeout(5000);
      if (s instanceof SSLSocket tls) {
        SSLParameters parameters = tls.getSSLParameters();
        parameters.setEndpointIdentificationAlgorithm("HTTPS");
        tls.setSSLParameters(parameters);
        tls.startHandshake();
      }
      Json.require(!cancelled && !engine.closed, "MQTT cancelled");
      var body = new ByteArrayOutputStream();
      var data = new DataOutputStream(body);
      utf(data, "MQTT");
      data.writeByte(4);
      data.writeByte(Json.text(snap, "username").isEmpty() ? 2 : 0xc2);
      data.writeShort(10);
      utf(data, "intend-" + UUID.randomUUID().toString().replace("-", "").substring(0, 16));
      if (!Json.text(snap, "username").isEmpty()) {
        utf(data, Json.text(snap, "username"));
        utf(data, password);
      }
      packet(s.getOutputStream(), 0x10, body.toByteArray());
      var in = new DataInputStream(s.getInputStream());
      Json.require(
        in.readUnsignedByte() == 0x20 &&
          in.readUnsignedByte() == 2 &&
          in.readUnsignedByte() == 0 &&
          in.readUnsignedByte() == 0,
        "Broker refused or invalid CONNACK; no publish sent"
      );
      Json.require(!cancelled && !engine.closed, "MQTT cancelled");
      body.reset();
      utf(data, Json.text(snap, "topic"));
      int qos = snap.path("qos").asInt();
      if (qos == 1) data.writeShort(1);
      data.write(Json.text(snap, "payload").getBytes(StandardCharsets.UTF_8));
      packet(s.getOutputStream(), qos == 1 ? 0x32 : 0x30, body.toByteArray());
      if (qos == 1) {
        try {
          Json.require(
            in.readUnsignedByte() == 0x40 &&
              in.readUnsignedByte() == 2 &&
              in.readUnsignedShort() == 1,
            "Expected matching PUBACK"
          );
          Json.require(!cancelled && !engine.closed, "MQTT cancelled");
        } catch (Exception error) {
          throw new IllegalArgumentException(
            "MQTT publish written but matching broker acknowledgement not received. Broker acceptance/subscriber delivery unknown; no retry. Assess before any manual resend."
          );
        }
      }
      packet(s.getOutputStream(), 0xe0, new byte[0]);
      return Json.obj()
        .put(
          "state",
          qos == 1
            ? "broker-acknowledged-not-subscriber-confirmed"
            : "written-not-delivery-confirmed"
        )
        .put("qos", qos)
        .put("kind", "mqtt311-single-publish")
        .put("payloadBytes", Json.text(snap, "payload").getBytes(StandardCharsets.UTF_8).length)
        .put(
          "note",
          qos == 1
            ? "Matching PUBACK received from broker. Subscriber delivery not proven. Connection closed; no reconnect/resend/persistent session. No values retained in report."
            : "Packet written after accepted CONNACK. QoS0 has no acknowledgement; subscriber delivery not proven. Connection closed. No values retained in report."
        );
    } finally {
      cancel();
      if (timeout != null) timeout.cancel(false);
      socket = null;
      busy.set(false);
    }
  }
}
