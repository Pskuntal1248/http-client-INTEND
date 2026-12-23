package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.*;
import java.nio.*;
import java.nio.charset.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import javax.net.ssl.*;

/** One literal-topic QoS0 subscription,one text message or bounded wait. No background session. */
final class MqttSubscribe {

  final Engine engine;
  final AtomicBoolean busy = new AtomicBoolean();
  ObjectNode review;
  String reviewedPassword = "";
  volatile Socket socket;
  volatile boolean cancelled;

  MqttSubscribe(Engine e) {
    engine = e;
  }

  synchronized JsonNode prepare(JsonNode a) {
    Json.require(!busy.get(), "Subscription active");
    review = null;
    reviewedPassword = "";
    Json.fields(
      a,
      Set.of("endpoint", "topic", "waitSeconds", "username", "qos"),
      "MQTT subscription"
    );
    int qos = a.path("qos").asInt(0);
    Json.require(
      (!a.has("qos") || a.path("qos").isIntegralNumber()) && (qos == 0 || qos == 1),
      "Subscription QoS0or1only"
    );
    String username = Json.text(a, "username");
    Json.require(!a.has("username") || a.path("username").isTextual(), "Username must be text");
    Json.require(
      username.getBytes(StandardCharsets.UTF_8).length <= 1024 &&
        username.chars().noneMatch(c -> c == 0 || c < 32),
      "Username bound1024/no controls"
    );
    String password = username.isEmpty()
      ? ""
      : engine.secrets.getOrDefault("mqtt:subscribe:password", "");
    Json.require(
      password.getBytes(StandardCharsets.UTF_8).length <= 4096 &&
        password.chars().noneMatch(c -> c == 0 || c < 32),
      "Password bound4096/no controls"
    );
    reviewedPassword = password;
    String endpoint = Json.text(a, "endpoint"),
      topic = Json.text(a, "topic");
    MqttInspector.endpoint(endpoint);
    Json.require(
      !topic.isBlank() &&
        topic.getBytes(StandardCharsets.UTF_8).length <= 1024 &&
        topic.chars().noneMatch(c -> c == 0 || c < 32) &&
        !topic.contains("#") &&
        !topic.contains("+"),
      "Literal topic1..1024bytes,no wildcards"
    );
    Json.require(
      a.path("waitSeconds").isIntegralNumber() &&
        a.path("waitSeconds").canConvertToInt() &&
        a.path("waitSeconds").asInt() >= 1 &&
        a.path("waitSeconds").asInt() <= 10,
      "Wait1..10seconds"
    );
    review = Json.obj()
      .put("id", UUID.randomUUID().toString())
      .put("expiresAt", System.currentTimeMillis() + 120000)
      .put("endpoint", endpoint)
      .put("topic", topic)
      .put("qos", qos)
      .put("username", username)
      .put(
        "credential",
        username.isEmpty()
          ? "No credentials"
          : "Session password sent in CONNECT to exact broker,value hidden. Username visible. Local plaintext broker can read credentials."
      )
      .put("waitSeconds", a.path("waitSeconds").asInt())
      .put(
        "effect",
        "Connect MQTT3.1.1 clean-session,subscribe literal topic QoS0/1 per exact selection,receive at most one UTF8 message up to64KB or wait bound,then disconnect. Broker sees topic/subscription and may charge;retained/private/untrusted message may arrive immediately. QoS1 receipt writes matching PUBACK once;not business processing guarantee. No publish/retry/backgroundsession. Result not automatically saved/shared withAI."
      );
    return review.deepCopy();
  }

  synchronized void decline() {
    review = null;
    reviewedPassword = "";
  }

  void cancel() {
    cancelled = true;
    try {
      if (socket != null) socket.close();
    } catch (Exception ignored) {}
  }

  record Packet(int type, byte[] body) {}

  static Packet read(DataInputStream in) throws Exception {
    return read(in, in.readUnsignedByte());
  }

  static Packet read(DataInputStream in, int type) throws Exception {
    int n = 0,
      m = 1,
      d,
      count = 0;
    do {
      Json.require(++count <= 4, "Invalid MQTT remaininglength");
      d = in.readUnsignedByte();
      n += (d & 127) * m;
      m *= 128;
    } while ((d & 128) != 0);
    Json.require(n <= 66564, "MQTT receive packet exceedsbound");
    byte[] bytes = in.readNBytes(n);
    Json.require(bytes.length == n, "Truncated MQTT packet");
    return new Packet(type, bytes);
  }

  static String utf(byte[] bytes) throws Exception {
    return StandardCharsets.UTF_8.newDecoder()
      .onMalformedInput(CodingErrorAction.REPORT)
      .onUnmappableCharacter(CodingErrorAction.REPORT)
      .decode(ByteBuffer.wrap(bytes))
      .toString();
  }

  JsonNode receive(JsonNode a) throws Exception {
    Json.require(busy.compareAndSet(false, true), "MQTT subscription active");
    cancelled = false;
    ScheduledFuture<?> timeout = null;
    try {
      ObjectNode snap;
      String password;
      synchronized (this) {
        Json.require(
          review != null &&
            Json.text(a, "id").equals(Json.text(review, "id")) &&
            review.path("expiresAt").asLong() > System.currentTimeMillis() &&
            a.path("approved").asBoolean(),
          "Exact subscription review missing/expired/declined"
        );
        snap = review;
        password = reviewedPassword;
        reviewedPassword = "";
        review = null;
        Json.require(
          password.equals(
            Json.text(snap, "username").isEmpty()
              ? ""
              : engine.secrets.getOrDefault("mqtt:subscribe:password", "")
          ),
          "MQTT subscription password changed during review. No connection made."
        );
      }
      URI uri = MqttInspector.endpoint(Json.text(snap, "endpoint"));
      Json.require(!cancelled && !engine.closed, "Subscription cancelled");
      Socket s = uri.getScheme().equals("mqtts")
        ? SSLSocketFactory.getDefault().createSocket()
        : new Socket();
      socket = s;
      timeout = engine.timer.schedule(this::cancel, 20, TimeUnit.SECONDS);
      Json.require(!cancelled && !engine.closed, "Subscription cancelled");
      s.connect(new InetSocketAddress(uri.getHost(), uri.getPort()), 5000);
      s.setSoTimeout(5000);
      if (s instanceof SSLSocket tls) {
        SSLParameters p = tls.getSSLParameters();
        p.setEndpointIdentificationAlgorithm("HTTPS");
        tls.setSSLParameters(p);
        tls.startHandshake();
      }
      var body = new ByteArrayOutputStream();
      var out = new DataOutputStream(body);
      MqttInspector.utf(out, "MQTT");
      out.writeByte(4);
      out.writeByte(Json.text(snap, "username").isEmpty() ? 2 : 0xc2);
      out.writeShort(20);
      MqttInspector.utf(out, "intend-sub-" + UUID.randomUUID().toString().substring(0, 8));
      if (!Json.text(snap, "username").isEmpty()) {
        MqttInspector.utf(out, Json.text(snap, "username"));
        MqttInspector.utf(out, password);
      }
      MqttInspector.packet(s.getOutputStream(), 16, body.toByteArray());
      var in = new DataInputStream(s.getInputStream());
      Packet ack = read(in);
      Json.require(
        ack.type == 32 && Arrays.equals(ack.body, new byte[] { 0, 0 }),
        "Broker refused/invalidCONNACK"
      );
      Json.require(!cancelled && !engine.closed, "Subscription cancelled");
      body.reset();
      out.writeShort(1);
      MqttInspector.utf(out, Json.text(snap, "topic"));
      out.writeByte(snap.path("qos").asInt());
      MqttInspector.packet(s.getOutputStream(), 0x82, body.toByteArray());
      ack = read(in);
      Json.require(
        ack.type == 0x90 &&
          ack.body.length == 3 &&
          ack.body[0] == 0 &&
          ack.body[1] == 1 &&
          ack.body[2] >= 0 &&
          ack.body[2] <= snap.path("qos").asInt(),
        "Broker refused/invalidSUBACKQoS"
      );
      int granted = ack.body[2];
      s.setSoTimeout(snap.path("waitSeconds").asInt() * 1000);
      Packet message;
      int first;
      try {
        first = in.readUnsignedByte();
      } catch (SocketTimeoutException noMessage) {
        Json.require(!cancelled && !engine.closed, "Subscription cancelled");
        MqttInspector.packet(s.getOutputStream(), 0xe0, new byte[0]);
        return Json.obj()
          .put("state", "wait-ended-no-message")
          .put(
            "note",
            "No complete message during boundedwait. Not proof topic has no messages. Clean session disconnected,no retry."
          );
      }
      message = read(in, first);
      Json.require(!cancelled && !engine.closed, "Subscription cancelled");
      int receivedQos = (message.type >> 1) & 3;
      Json.require(
        message.type >> 4 == 3 &&
          receivedQos <= granted &&
          receivedQos <= 1 &&
          message.body.length >= 2,
        "Unsupported PUBLISHflags/QoS"
      );
      Json.require(receivedQos == 1 || (message.type & 8) == 0, "QoS0duplicateflaginvalid");
      int topicSize = ((message.body[0] & 255) << 8) | (message.body[1] & 255);
      Json.require(
        topicSize >= 1 && topicSize + 2 <= message.body.length,
        "InvalidMQTTtopiclength"
      );
      String topic = utf(Arrays.copyOfRange(message.body, 2, 2 + topicSize));
      Json.require(topic.equals(Json.text(snap, "topic")), "Receivedtopicdoesnotmatchreview");
      int offset = 2 + topicSize,
        identifier = 0;
      if (receivedQos == 1) {
        Json.require(offset + 2 <= message.body.length, "MissingQoS1identifier");
        identifier = ((message.body[offset] & 255) << 8) | (message.body[offset + 1] & 255);
        Json.require(identifier != 0, "QoS1identifiermustnonzero");
        offset += 2;
      }
      byte[] payload = Arrays.copyOfRange(message.body, offset, message.body.length);
      Json.require(payload.length <= 65536, "Messagepayloadexceeds64KB");
      String text = utf(payload);
      if (receivedQos == 1) MqttInspector.packet(s.getOutputStream(), 0x40, new byte[] {
        (byte) (identifier >> 8),
        (byte) identifier,
      });
      MqttInspector.packet(s.getOutputStream(), 0xe0, new byte[0]);
      return Json.obj()
        .put("state", "one-message-received")
        .put("qos", receivedQos)
        .put("duplicate", (message.type & 8) != 0)
        .put("pubackWritten", receivedQos == 1)
        .put("retained", (message.type & 1) != 0)
        .put("payload", text)
        .put("payloadBytes", payload.length)
        .put(
          "note",
          "Private/untrusted message data,plain textonly,no execution/modeldisclosure/save. One literal-topic clean-session subscription closed. Not ongoing listen or delivery guarantee."
        );
    } finally {
      cancel();
      if (timeout != null) timeout.cancel(false);
      socket = null;
      busy.set(false);
    }
  }
}
