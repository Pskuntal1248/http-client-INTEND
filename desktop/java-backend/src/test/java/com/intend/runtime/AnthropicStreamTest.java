package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.nio.charset.*;
import org.junit.jupiter.api.*;

class AnthropicStreamTest {

  String event(String type, String rest) {
    return "data: {\"type\":\"" + type + "\"" + rest + "}\n\n";
  }

  String sequence() {
    return (
      event("message_start", ",\"message\":{\"role\":\"assistant\"}") +
      event(
        "content_block_start",
        ",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}"
      ) +
      event(
        "content_block_delta",
        ",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"雪 native\"}"
      ) +
      event("content_block_stop", ",\"index\":0") +
      event("message_delta", ",\"delta\":{\"stop_reason\":\"end_turn\"}") +
      event("message_stop", "")
    );
  }

  @Test
  void nativeTextComplete() throws Exception {
    assertEquals(
      "雪 native",
      AnthropicStream.read(
        new ByteArrayInputStream(sequence().getBytes(StandardCharsets.UTF_8)),
        t -> {}
      )
        .at("/content/0/text")
        .asText()
    );
  }

  @Test
  void truncationToolsPrematureStopsRefuse() {
    for (String text : new String[] {
      sequence().replace(event("message_stop", ""), ""),
      event("message_stop", ""),
      sequence().replace("text_delta", "input_json_delta"),
      sequence().replace("end_turn", "tool_use"),
    })
      assertThrows(Exception.class, () ->
        AnthropicStream.read(
          new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)),
          t -> {}
        )
      );
  }

  String toolSequence() {
    return (
      event("message_start", ",\"message\":{\"role\":\"assistant\"}") +
      event(
        "content_block_start",
        ",\"index\":0,\"content_block\":{\"type\":\"tool_use\",\"id\":\"native-tool\",\"name\":\"inspect_request\",\"input\":{}}"
      ) +
      event(
        "content_block_delta",
        ",\"index\":0,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"{\"}"
      ) +
      event(
        "content_block_delta",
        ",\"index\":0,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"}\"}"
      ) +
      event("content_block_stop", ",\"index\":0") +
      event("message_delta", ",\"delta\":{\"stop_reason\":\"tool_use\"}") +
      event("message_stop", "")
    );
  }

  @Test
  void fragmentedNativeToolsNeedCompletionAndOptin() throws Exception {
    String sequence = toolSequence();
    var result = AnthropicStream.read(
      new ByteArrayInputStream(sequence.getBytes(StandardCharsets.UTF_8)),
      t -> {},
      true
    );
    assertEquals("inspect_request", result.at("/content/0/name").asText());
    assertTrue(result.at("/content/0/input").isObject());
    assertThrows(Exception.class, () ->
      AnthropicStream.read(
        new ByteArrayInputStream(sequence.getBytes(StandardCharsets.UTF_8)),
        t -> {}
      )
    );
    String truncated = sequence.replace(event("message_stop", ""), "");
    assertThrows(Exception.class, () ->
      AnthropicStream.read(
        new ByteArrayInputStream(truncated.getBytes(StandardCharsets.UTF_8)),
        t -> {},
        true
      )
    );
  }
}
