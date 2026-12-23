package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import java.net.URI;
import java.nio.*;
import java.nio.charset.*;
import java.util.*;
import java.util.concurrent.*;
import org.eclipse.paho.client.mqttv3.*;
import org.eclipse.paho.client.mqttv3.persist.MemoryPersistence;

/** MQTT3.1.1 clean-session text workflow. No reconnect, retained publish default, or filesystem persistence. */
final class MqttSession {

  static final Semaphore CONNECTIONS = new Semaphore(8);
  final Engine.Run run;
  volatile MqttClient client;
  final CompletableFuture<Void> done = new CompletableFuture<>();

  MqttSession(Engine.Run r) {
    run = r;
  }

  void execute(
    JsonNode request,
    Map<String, String> vars,
    Map<String, String> secrets
  ) throws Exception {
    URI uri;
    try {
      uri = URI.create(Json.interpolate(Json.text(request, "url"), vars));
    } catch (Exception e) {
      throw new IllegalArgumentException("Invalid MQTT broker URL");
    }
    Json.require(
      Set.of("tcp", "ssl").contains(uri.getScheme()) &&
        uri.getHost() != null &&
        uri.getUserInfo() == null &&
        uri.getQuery() == null &&
        uri.getFragment() == null &&
        (uri.getPath() == null || uri.getPath().isEmpty()) &&
        uri.toString().length() <= 8192,
      "MQTT URL needs tcp://host:port or ssl://host:port without path, credentials or query"
    );
    Json.require(
      request.path("headers").isEmpty() && request.path("params").isEmpty(),
      "MQTT does not use HTTP headers or query rows"
    );
    String kind = Json.text(request.path("auth"), "kind");
    Json.require(
      Set.of("none", "", "basic").contains(kind),
      "MQTT supports no auth or Basic username/password fields only"
    );
    JsonNode config = Json.parse(
      Json.text(request, "body").isBlank() ? "{}" : Json.text(request, "body")
    );
    Json.fields(
      config,
      Set.of("subscriptions", "clientId", "keepAliveSeconds"),
      "MQTT configuration"
    );
    Json.require(
      !config.has("clientId") || config.path("clientId").isTextual(),
      "MQTT clientId must be text"
    );
    String id = config.has("clientId")
      ? Json.text(config, "clientId")
      : "intend-" + UUID.randomUUID();
    Json.require(
      !id.isBlank() && id.length() <= 128 && id.chars().noneMatch(c -> c < 32 || c == 127),
      "Invalid MQTT client ID"
    );
    int keepAlive = config.path("keepAliveSeconds").asInt(30);
    Json.require(
      !config.has("keepAliveSeconds") ||
        (config.path("keepAliveSeconds").isIntegralNumber() &&
          config.path("keepAliveSeconds").canConvertToInt()),
      "MQTT keepAliveSeconds must be an integer"
    );
    Json.require(keepAlive >= 10 && keepAlive <= 300, "MQTT keep alive range is 10-300 seconds");
    JsonNode subscriptions = config.path("subscriptions");
    Json.require(
      subscriptions.isMissingNode() || (subscriptions.isArray() && subscriptions.size() <= 100),
      "MQTT supports up to100 subscription rows"
    );
    List<String> topics = new ArrayList<>();
    List<Integer> qos = new ArrayList<>();
    for (JsonNode row : subscriptions) {
      Json.fields(row, Set.of("topic", "qos"), "MQTT subscription");
      Json.require(row.path("topic").isTextual(), "MQTT topic must be text");
      String topic = Json.interpolate(row.path("topic").asText(), vars);
      topic(topic, true);
      int q = row.path("qos").asInt(0);
      Json.require(
        !row.has("qos") ||
          (row.path("qos").isIntegralNumber() && row.path("qos").canConvertToInt()),
        "MQTT qos must be an integer"
      );
      Json.require(q >= 0 && q <= 2, "MQTT qos range is 0-2");
      topics.add(topic);
      qos.add(q);
    }
    MqttConnectOptions options = new MqttConnectOptions();
    options.setMqttVersion(MqttConnectOptions.MQTT_VERSION_3_1_1);
    options.setCleanSession(true);
    options.setHttpsHostnameVerificationEnabled(true);
    options.setAutomaticReconnect(false);
    options.setConnectionTimeout(15);
    options.setKeepAliveInterval(keepAlive);
    if (kind.equals("basic")) {
      String password = Json.interpolate(
        secrets.getOrDefault("request:" + Json.text(request, "id") + ":auth", ""),
        vars
      );
      Json.require(!password.isEmpty(), "Enter MQTT password for this session");
      options.setUserName(Json.interpolate(Json.text(request.path("auth"), "username"), vars));
      options.setPassword(password.toCharArray());
    }
    Json.require(
      CONNECTIONS.tryAcquire(),
      "Eight MQTT connection workers are still closing; wait up to15seconds"
    );
    try {
      run.check();
      client = new MqttClient(uri.toString(), id, new MemoryPersistence());
      client.setTimeToWait(15000);
      client.setCallback(
        new MqttCallback() {
          public void connectionLost(Throwable cause) {
            done.completeExceptionally(
              new IllegalArgumentException("MQTT connection lost. No reconnect performed.")
            );
          }

          public void deliveryComplete(IMqttDeliveryToken token) {}

          public void messageArrived(String topic, MqttMessage message) {
            try {
              run.check();
              byte[] payload = message.getPayload();
              Json.require(payload.length <= 65536, "MQTT message exceeds64KB text preview");
              String text;
              try {
                text = StandardCharsets.UTF_8.newDecoder()
                  .onMalformedInput(CodingErrorAction.REPORT)
                  .decode(ByteBuffer.wrap(payload))
                  .toString();
              } catch (CharacterCodingException e) {
                text = "[binary payload: " + payload.length + " bytes]";
              }
              run.event(
                "< " +
                  topic +
                  " qos=" +
                  message.getQos() +
                  " retained=" +
                  message.isRetained() +
                  " " +
                  text
              );
            } catch (Exception e) {
              done.completeExceptionally(e);
            }
          }
        }
      );
      try {
        run.check();
        client.connect(options);
        run.check();
        synchronized (run) {
          run.check();
          run.value.put("state", "running").put("protocolState", "MQTT connected");
        }
        run.event("MQTT3.1.1 connected; clean session, no automatic reconnect");
        if (!topics.isEmpty()) client.subscribe(
          topics.toArray(String[]::new),
          qos.stream().mapToInt(Integer::intValue).toArray()
        );
        done.get(300, TimeUnit.SECONDS);
      } finally {
        close();
      }
    } finally {
      CONNECTIONS.release();
    }
  }

  static void topic(String value, boolean filter) {
    Json.require(
      !value.isEmpty() &&
        value.getBytes(StandardCharsets.UTF_8).length <= 65535 &&
        value.indexOf(0) < 0,
      "Invalid MQTT topic"
    );
    if (!filter) Json.require(
      !value.contains("+") && !value.contains("#"),
      "Publish topic cannot contain wildcards"
    );
    else {
      String[] levels = value.split("/", -1);
      for (int i = 0; i < levels.length; i++) {
        String level = levels[i];
        Json.require(
          !level.contains("#") || (level.equals("#") && i == levels.length - 1),
          "MQTT # wildcard must be the final full level"
        );
        Json.require(
          !level.contains("+") || level.equals("+"),
          "MQTT + wildcard must occupy a full level"
        );
      }
    }
  }

  void publish(String raw) {
    try {
      run.check();
      JsonNode data = Json.parse(raw);
      Json.fields(data, Set.of("topic", "payload", "qos", "retained"), "MQTT publish");
      Json.require(
        data.path("topic").isTextual() && data.path("payload").isTextual(),
        "MQTT publish needs text topic and payload"
      );
      String topic = Json.text(data, "topic");
      topic(topic, false);
      Json.require(
        data.path("payload").asText().getBytes(StandardCharsets.UTF_8).length <= 65536,
        "MQTT publish exceeds64KB"
      );
      int qos = data.path("qos").asInt(0);
      Json.require(
        (!data.has("qos") ||
          (data.path("qos").isIntegralNumber() && data.path("qos").canConvertToInt())) &&
          qos >= 0 &&
          qos <= 2,
        "Invalid MQTT publish qos"
      );
      Json.require(
        !data.has("retained") || data.path("retained").isBoolean(),
        "MQTT retained must be boolean"
      );
      Json.require(client != null && client.isConnected(), "MQTT is not connected");
      MqttMessage message = new MqttMessage(
        Json.text(data, "payload").getBytes(StandardCharsets.UTF_8)
      );
      message.setQos(qos);
      message.setRetained(data.path("retained").asBoolean(false));
      client.publish(topic, message);
      run.event(
        "> " +
          topic +
          " qos=" +
          qos +
          " retained=" +
          message.isRetained() +
          " " +
          Json.text(data, "payload")
      );
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalArgumentException("MQTT publish failed. No automatic retry performed.");
    }
  }

  void cancel() {
    done.complete(null);
  }

  void close() {
    done.complete(null);
    MqttClient c = client;
    if (c != null) try {
      c.disconnectForcibly(0, 0, false);
    } catch (Exception ignored) {}
    if (c != null) try {
      c.close();
    } catch (Exception ignored) {}
  }
}
