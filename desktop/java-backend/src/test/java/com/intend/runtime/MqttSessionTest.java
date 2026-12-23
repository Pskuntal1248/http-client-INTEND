package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class MqttSessionTest {

  @Test
  void topicWildcardsAndEmptyLevels() {
    for (String t : new String[] { "a/+", "a/#", "+/b", "#", "a//b" })
      assertDoesNotThrow(() -> MqttSession.topic(t, true));
    for (String t : new String[] { "", "a#", "a/#/b", "a+", "a/+b", "a\0b" })
      assertThrows(IllegalArgumentException.class, () -> MqttSession.topic(t, true));
    for (String t : new String[] { "a/+", "#", "" })
      assertThrows(IllegalArgumentException.class, () -> MqttSession.topic(t, false));
    assertDoesNotThrow(() -> MqttSession.topic("雪/topic", false));
  }

  @Test
  void publishParsingRejectsBeforeConnection() {
    try (Engine e = new Engine(new Store(java.nio.file.Path.of("unused-fixture-path")))) {
      var r = e.new Run(Json.obj().put("id", "mqtt").put("name", "MQTT"));
      var m = new MqttSession(r);
      for (String json : new String[] {
        "{}",
        "{\"topic\":\"a\",\"payload\":7}",
        "{\"topic\":\"a\",\"payload\":\"x\",\"retained\":\"false\"}",
        "{\"topic\":\"a\",\"payload\":\"x\",\"qos\":1.5}",
        "{\"topic\":\"a\",\"payload\":\"x\",\"unknown\":true}",
        "{\"topic\":\"a\",\"payload\":\"x\",\"qos\":4294967296}",
      })
        assertThrows(IllegalArgumentException.class, () -> m.publish(json));
    }
  }
}
