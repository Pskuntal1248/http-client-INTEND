package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.nio.charset.*;
import org.junit.jupiter.api.*;

class McpSseTest {

  com.fasterxml.jackson.databind.JsonNode read(String text) throws Exception {
    return McpSse.read(
      new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)),
      Json.M.getNodeFactory().numberNode(7)
    );
  }

  String result =
    "data: {\"jsonrpc\":\"2.0\",\"id\":7,\"result\":{\"text\":\"literal <script>🙂</script>\"}}\n\n";

  @Test
  void matchingResponseMultilineCrLfBomCommentsAndInertNotifications() throws Exception {
    var r = read(
      "\ufeff: comment\r\nid: resumable-but-unused\r\nretry: 1\r\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/message\",\r\ndata: \"params\":{\"data\":\"untrusted fixture\"}}\r\n\r\n" +
        result
    );
    assertEquals("literal <script>🙂</script>", r.at("/result/text").asText());
    assertEquals(1, r.path("intendUntrustedNotifications").size());
  }

  @Test
  void malformedWrongIdReverseRequestBatchEofAndBoundsRefuse() throws Exception {
    for (String bad : new String[] {
      result.replace("\"id\":7", "\"id\":8"),
      "data: {\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"sampling/createMessage\"}\n\n",
      "data: []\n\n",
      result.strip(),
      "data: nope\n\n",
      "data: " + "x".repeat(65536) + "\n\n",
      "data: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/message\"}\n\n".repeat(65) + result,
    })
      assertThrows(Exception.class, () -> read(bad));
    assertThrows(Exception.class, () ->
      McpSse.read(
        new ByteArrayInputStream(new byte[] { (byte) 0xff, 10 }),
        Json.M.getNodeFactory().numberNode(7)
      )
    );
  }
}
