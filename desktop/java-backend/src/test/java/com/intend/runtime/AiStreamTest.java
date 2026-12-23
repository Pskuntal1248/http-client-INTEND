package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.nio.charset.*;
import org.junit.jupiter.api.*;

class AiStreamTest {

  @Test
  void utf8AndCompletion() throws Exception {
    String s =
      "data: {\"choices\":[{\"delta\":{\"content\":\"雪\"},\"finish_reason\":null}]}\n\ndata: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
    assertEquals(
      "雪",
      AiStream.read(new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8)), t -> {})
        .at("/choices/0/message/content")
        .asText()
    );
  }

  @Test
  void truncatedAndToolsCannotComplete() {
    for (String s : new String[] {
      "data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\n\n",
      "data: {\"choices\":[{\"delta\":{\"tool_calls\":[]}}]}\n\ndata: [DONE]\n\n",
    })
      assertThrows(Exception.class, () ->
        AiStream.read(new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8)), t -> {})
      );
  }

  @Test
  void assemblesToolArgumentsOnlyAfterComplete() throws Exception {
    String s =
      "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call\",\"type\":\"function\",\"function\":{\"name\":\"inspect_\",\"arguments\":\"{\"}}]}}]}\n\ndata: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"name\":\"request\",\"arguments\":\"}\"}}]},\"finish_reason\":\"tool_calls\"}]}\n\ndata: [DONE]\n\n";
    var msg = AiStream.read(
      new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8)),
      t -> {},
      true
    ).at("/choices/0/message");
    assertEquals("inspect_request", msg.at("/tool_calls/0/function/name").asText());
    assertEquals("{}", msg.at("/tool_calls/0/function/arguments").asText());
    String truncated = s.substring(0, s.indexOf("data: [DONE]"));
    assertThrows(Exception.class, () ->
      AiStream.read(
        new ByteArrayInputStream(truncated.getBytes(StandardCharsets.UTF_8)),
        t -> {},
        true
      )
    );
    assertThrows(Exception.class, () ->
      AiStream.read(new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8)), t -> {})
    );
  }
}
