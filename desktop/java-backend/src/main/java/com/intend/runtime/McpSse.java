package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.*;
import java.nio.charset.*;

/** Bounded single POST response stream. Never handles reverse requests or executes notifications. */
final class McpSse {

  static JsonNode read(InputStream input, JsonNode id) throws Exception {
    ByteArrayOutputStream line = new ByteArrayOutputStream();
    StringBuilder data = new StringBuilder();
    ArrayNode notifications = Json.arr();
    int bytes = 0,
      eventBytes = 0;
    boolean first = true;
    for (int c; (c = input.read()) != -1; ) {
      Json.require(++bytes <= Json.LIMIT, "MCP SSE exceeds2MB;acceptance unknown,no retry");
      if (c != 10) {
        Json.require(line.size() < 65536, "MCP SSE line exceeds64KB;acceptance unknown");
        line.write(c);
        continue;
      }
      String text = decode(line.toByteArray());
      line.reset();
      if (first) {
        first = false;
        if (text.startsWith("\ufeff")) text = text.substring(1);
      }
      if (text.endsWith("\r")) text = text.substring(0, text.length() - 1);
      if (text.isEmpty()) {
        if (data.length() == 0) continue;
        String event = data.substring(0, data.length() - 1);
        data.setLength(0);
        eventBytes = 0;
        JsonNode message = SchemaCheck.parse(event);
        Json.require(
          message != null && message.isObject() && Json.text(message, "jsonrpc").equals("2.0"),
          "MCP SSE expects single JSON-RPC objects,not batches"
        );
        if (message.has("method")) {
          Json.require(
            !message.has("id"),
            "MCP reverse request unsupported;no response/action sent"
          );
          Json.require(
            message.path("method").isTextual() &&
              message.path("method").asText().length() <= 200 &&
              notifications.size() < 64,
            "MCP notification limit64/namebound200"
          );
          notifications.add(message);
          continue;
        }
        Json.require(
          SchemaCheck.equal(message.path("id"), id) && message.has("result") ^ message.has("error"),
          "MCP SSE mismatched response;acceptance unknown,no retry"
        );
        ObjectNode result = (ObjectNode) message;
        Json.require(
          !result.has("intendUntrustedNotifications"),
          "Reserved MCP inspection field conflict"
        );
        result.set("intendUntrustedNotifications", notifications);
        return result;
      }
      if (text.startsWith(":")) continue;
      int colon = text.indexOf(':');
      String field = colon < 0 ? text : text.substring(0, colon),
        value = colon < 0 ? "" : text.substring(colon + 1);
      if (value.startsWith(" ")) value = value.substring(1);
      if (field.equals("data")) {
        eventBytes += value.getBytes(StandardCharsets.UTF_8).length + 1;
        Json.require(eventBytes <= 262144, "MCP SSE event exceeds256KB");
        data.append(value).append('\n');
      } /* event,id,retry ignored. No resumption/retry scheduling. */
    }
    throw new IllegalArgumentException(
      "MCP SSE ended without complete matching response. Remote acceptance unknown,no retry"
    );
  }

  static String decode(byte[] b) throws Exception {
    return StandardCharsets.UTF_8.newDecoder()
      .onMalformedInput(CodingErrorAction.REPORT)
      .onUnmappableCharacter(CodingErrorAction.REPORT)
      .decode(ByteBuffer.wrap(b))
      .toString();
  }
}
