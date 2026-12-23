package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.charset.*;
import java.util.*;
import java.util.function.Consumer;

/** Native bounded Messages SSE. Only complete text/tool blocks, never thinking or unknown events. */
final class AnthropicStream {

  static JsonNode read(InputStream in, Consumer<String> preview) throws Exception {
    return read(in, preview, false);
  }

  static JsonNode read(
    InputStream in,
    Consumer<String> preview,
    boolean allowTools
  ) throws Exception {
    Reader reader = new InputStreamReader(
      in,
      StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
    );
    StringBuilder line = new StringBuilder(),
      event = new StringBuilder(),
      text = new StringBuilder(),
      args = new StringBuilder();
    ArrayNode blocks = Json.arr();
    ObjectNode current = null;
    Set<String> ids = new HashSet<>();
    String stop = "";
    boolean started = false,
      stopped = false,
      finish = false,
      block = false;
    int count = 0,
      received = 0,
      index = -1,
      tools = 0;
    for (int c; (c = reader.read()) != -1; ) {
      Json.require(++received <= Json.LIMIT, "Native AI stream exceeds2MBcharacters");
      if (c == '\r') continue;
      if (c != '\n') {
        Json.require(line.length() < 65536, "Native stream line exceeds64KB");
        line.append((char) c);
        continue;
      }
      String l = line.toString();
      line.setLength(0);
      if (l.startsWith("data:")) {
        if (event.length() > 0) event.append('\n');
        event.append(l.substring(5).stripLeading());
        Json.require(event.length() <= 256 * 1024, "Native stream event too large");
      } else if (l.isEmpty() && event.length() > 0) {
        Json.require(++count <= 10000, "Native stream exceeds10kevents");
        JsonNode d = Json.parse(event.toString());
        event.setLength(0);
        String type = Json.text(d, "type");
        switch (type) {
          case "ping" -> {
          }
          case "message_start" -> {
            Json.require(
              !started && Json.text(d.path("message"), "role").equals("assistant"),
              "Invalid message start"
            );
            started = true;
          }
          case "content_block_start" -> {
            Json.require(
              started && !finish && !block && d.path("index").asInt(-1) == index + 1,
              "Invalid native block start"
            );
            index++;
            Json.require(index < 64, "Native blocks exceed64");
            block = true;
            JsonNode content = d.path("content_block");
            String kind = Json.text(content, "type");
            Json.require(
              kind.equals("text") || (allowTools && kind.equals("tool_use")),
              "Unsupported native block"
            );
            current = Json.obj().put("type", kind);
            args.setLength(0);
            if (kind.equals("text")) {
              current.put("text", Json.text(content, "text"));
              text.append(Json.text(content, "text"));
              Json.require(text.length() <= Json.LIMIT, "Native text too large");
              preview.accept(text.toString());
            } else {
              String id = Json.text(content, "id"),
                name = Json.text(content, "name");
              Json.require(
                ++tools <= 8 &&
                  !id.isBlank() &&
                  id.length() <= 200 &&
                  ids.add(id) &&
                  !name.isBlank() &&
                  name.length() <= 200 &&
                  content.path("input").isObject() &&
                  content.path("input").isEmpty(),
                "Invalid native streamed tool"
              );
              current.put("id", id).put("name", name);
            }
          }
          case "content_block_delta" -> {
            Json.require(block && d.path("index").asInt(-1) == index, "Invalid native delta index");
            JsonNode delta = d.path("delta");
            if (Json.text(current, "type").equals("text")) {
              Json.require(
                Json.text(delta, "type").equals("text_delta") && delta.path("text").isTextual(),
                "Unsupported native text delta"
              );
              String value = Json.text(delta, "text");
              current.put("text", Json.text(current, "text") + value);
              text.append(value);
              Json.require(text.length() <= Json.LIMIT, "Native text too large");
              preview.accept(text.toString());
            } else {
              Json.require(
                Json.text(delta, "type").equals("input_json_delta") &&
                  delta.path("partial_json").isTextual(),
                "Unsupported native tool delta"
              );
              args.append(Json.text(delta, "partial_json"));
              Json.require(args.length() <= 65536, "Native tool JSON exceeds64KB");
            }
          }
          case "content_block_stop" -> {
            Json.require(block && d.path("index").asInt(-1) == index, "Invalid native block stop");
            if (Json.text(current, "type").equals("tool_use")) {
              JsonNode input = args.isEmpty() ? Json.obj() : SchemaCheck.parse(args.toString());
              Json.require(input.isObject(), "Native tool arguments need object");
              current.set("input", input);
            }
            blocks.add(current);
            current = null;
            block = false;
          }
          case "message_delta" -> {
            stop = Json.text(d.path("delta"), "stop_reason");
            Json.require(
              started &&
                !block &&
                !finish &&
                (Set.of("end_turn", "max_tokens", "stop_sequence").contains(stop) ||
                  (allowTools && stop.equals("tool_use"))),
              "Unsupported native stop reason"
            );
            Json.require(
              tools == 0 ? !stop.equals("tool_use") : stop.equals("tool_use"),
              "Native tools missing complete stop"
            );
            finish = true;
          }
          case "message_stop" -> {
            Json.require(started && finish && !block, "Premature native message stop");
            stopped = true;
          }
          default -> throw new IllegalArgumentException(
            "Unsupported native SSE event or provider error. No completed result."
          );
        }
        if (stopped) break;
      }
    }
    Json.require(stopped, "Native stream truncated. Partial preview is not a result.");
    return Json.obj().set("content", blocks);
  }
}
