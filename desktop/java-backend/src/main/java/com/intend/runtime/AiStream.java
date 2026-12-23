package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.charset.*;
import java.util.*;
import java.util.function.Consumer;

/** Bounded compatible Chat Completions SSE. Partial text is never a completed response. */
final class AiStream {

  static JsonNode read(InputStream in, Consumer<String> preview) throws Exception {
    return read(in, preview, false);
  }

  static JsonNode read(
    InputStream in,
    Consumer<String> preview,
    boolean allowTools
  ) throws Exception {
    TreeMap<Integer, ObjectNode> tools = new TreeMap<>();
    String stop = "";
    var decoder = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT);
    Reader reader = new InputStreamReader(in, decoder);
    StringBuilder line = new StringBuilder(),
      event = new StringBuilder(),
      text = new StringBuilder();
    int received = 0,
      count = 0;
    boolean done = false,
      finished = false;
    for (int c; (c = reader.read()) != -1; ) {
      Json.require(++received <= Json.LIMIT, "AI stream exceeds2MBcharacters");
      if (c == '\r') continue;
      if (c != '\n') {
        Json.require(line.length() < 65536, "AI stream line exceeds64KB");
        line.append((char) c);
        continue;
      }
      String l = line.toString();
      line.setLength(0);
      if (l.startsWith("data:")) {
        if (event.length() > 0) event.append('\n');
        event.append(l.substring(5).stripLeading());
        Json.require(event.length() <= 256 * 1024, "AI stream event exceeds256KB");
      } else if (l.isEmpty() && event.length() > 0) {
        Json.require(++count <= 10000, "AI stream exceeds10kevents");
        String data = event.toString();
        event.setLength(0);
        if (data.equals("[DONE]")) {
          done = true;
          break;
        }
        JsonNode chunk = Json.parse(data);
        Json.require(!chunk.has("error"), "AI stream error returned");
        JsonNode choices = chunk.path("choices");
        Json.require(choices.isArray() && choices.size() <= 1, "Unsupported AI stream choices");
        if (choices.isEmpty()) continue;
        JsonNode choice = choices.get(0),
          delta = choice.path("delta");
        Json.require(!finished, "Stream content after finish");
        Json.require(!delta.has("function_call"), "Legacy streamed function calls unsupported");
        if (delta.has("tool_calls")) {
          Json.require(
            allowTools && delta.path("tool_calls").isArray(),
            "AI workbench does not execute streamed tools"
          );
          for (JsonNode part : delta.path("tool_calls")) {
            int index = part.path("index").asInt(-1);
            Json.require(index >= 0 && index < 8, "Tool stream exceeds8tools");
            ObjectNode tool = tools.computeIfAbsent(index, n -> {
              ObjectNode t = Json.obj().put("id", "").put("type", "function");
              t.set("function", Json.obj().put("name", "").put("arguments", ""));
              return t;
            });
            if (part.has("type")) Json.require(
              Json.text(part, "type").equals("function"),
              "Unsupported streamed tooltype"
            );
            if (part.has("id")) {
              Json.require(
                tool.path("id").asText().isEmpty() &&
                  part.path("id").isTextual() &&
                  Json.text(part, "id").length() <= 200,
                "Invalid streamed tool ID"
              );
              tool.put("id", Json.text(part, "id"));
            }
            JsonNode fn = part.path("function");
            for (String field : List.of("name", "arguments"))
              if (fn.has(field)) {
                Json.require(fn.path(field).isTextual(), "Invalid tool delta");
                ObjectNode f = (ObjectNode) tool.path("function");
                String value = Json.text(f, field) + Json.text(fn, field);
                Json.require(
                  value.length() <= (field.equals("name") ? 200 : 65536),
                  "Tool delta limit"
                );
                f.put(field, value);
              }
          }
        }
        if (delta.has("content") && !delta.get("content").isNull()) {
          Json.require(delta.get("content").isTextual(), "Unsupported content block");
          text.append(delta.get("content").asText());
          Json.require(text.length() <= Json.LIMIT, "AI stream text exceeds2MB");
          preview.accept(text.toString());
        }
        if (
          !choice.path("finish_reason").isMissingNode() && !choice.path("finish_reason").isNull()
        ) {
          stop = choice.path("finish_reason").asText();
          Json.require(
            stop.equals("stop") ||
              stop.equals("length") ||
              (allowTools && stop.equals("tool_calls")),
            "Unsupported AI stream finish"
          );
          finished = true;
        }
      }
    }
    Json.require(
      done && finished,
      "AI stream ended without completion. Partial preview is not a result."
    );
    ObjectNode message = Json.obj().put("role", "assistant").put("content", text.toString());
    if (!tools.isEmpty()) {
      Json.require(stop.equals("tool_calls"), "Tool stream missing tool_calls finish");
      ArrayNode calls = Json.arr();
      Set<String> ids = new HashSet<>();
      int expected = 0;
      for (var entry : tools.entrySet()) {
        ObjectNode t = entry.getValue();
        Json.require(
          entry.getKey() == expected++ &&
            !Json.text(t, "id").isBlank() &&
            ids.add(Json.text(t, "id")) &&
            !Json.text(t.path("function"), "name").isBlank(),
          "Incomplete tool stream"
        );
        JsonNode args = SchemaCheck.parse(Json.text(t.path("function"), "arguments"));
        Json.require(args.isObject(), "Tool arguments must be object");
        calls.add(t);
      }
      message.set("tool_calls", calls);
    } else Json.require(!stop.equals("tool_calls"), "Missing streamed tools");
    return Json.obj().set("choices", Json.arr().add(Json.obj().set("message", message)));
  }
}
