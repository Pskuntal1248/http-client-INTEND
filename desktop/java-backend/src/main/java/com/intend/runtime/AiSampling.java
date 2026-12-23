package com.intend.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Set;

final class AiSampling {

  static void apply(String provider, JsonNode ai, ObjectNode payload) {
    if (!ai.has("sampling")) return;
    Json.require(
      Set.of("custom", "openai").contains(provider),
      "Sampling override supports custom/OpenAI-compatible adapters only. Use provider default for other adapters."
    );
    JsonNode q = ai.path("sampling");
    payload.set(Json.text(q, "kind"), q.path("value").deepCopy());
  }
}
