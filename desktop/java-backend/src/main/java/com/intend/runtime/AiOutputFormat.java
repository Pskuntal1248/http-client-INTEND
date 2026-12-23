package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Explicit compatible JSON object mode plus independent local shape check,never a schema claim. */
final class AiOutputFormat {

  static void apply(String provider, JsonNode ai, ArrayNode messages, ObjectNode payload) {
    if (!ai.has("outputFormat") || Json.text(ai, "outputFormat").equals("default")) return;
    Json.require(
      Set.of("custom", "openai").contains(provider),
      "JSON object mode supports custom/OpenAI-compatible adapters only"
    );
    Json.require(
      Json.text(ai, "outputFormat").equals("json_object"),
      "Unsupported AI output format"
    );
    boolean asksJson = false;
    for (JsonNode message : messages)
      if (Json.text(message, "content").toLowerCase(Locale.ROOT).contains("json")) asksJson = true;
    Json.require(
      asksJson,
      "JSON object mode requires JSON instruction in user/system prompt. No instruction inserted automatically."
    );
    payload.set("response_format", Json.obj().put("type", "json_object"));
  }

  static ObjectNode inspect(String text) {
    boolean passed = false;
    String code;
    try {
      Json.require(
        text.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= Json.LIMIT,
        "Output2MB"
      );
      JsonNode n = SchemaCheck.EXACT.reader()
        .with(com.fasterxml.jackson.core.JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
        .readTree(text);
      passed = n.isObject();
      code = passed ? "valid-json-object" : "not-json-object";
    } catch (Exception e) {
      code = "invalid-json-or-bound-exceeded";
    }
    ObjectNode result = Json.obj()
      .put("target", "AI output JSON object")
      .put("operator", "local-json-object-shape")
      .put("passed", passed)
      .put("actual", "")
      .put("expected", "")
      .put(
        "message",
        code +
          ". Local syntax/top-level object check only,not schema/provider support/semantic validation."
      );
    result.set(
      "assertionResult",
      Json.obj()
        .put("state", passed ? "passed" : "violated")
        .put("code", code + " (syntax/object only,not schema/meaning)")
    );
    return result;
  }
}
