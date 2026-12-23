package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Expand string values only. Object keys and JSON types are not template programs. */
final class VariableTemplates {

  static JsonNode expand(JsonNode value, Map<String, String> variables) throws Exception {
    return visit(value, variables, 0, new int[] { 0, 0 });
  }

  static void budget(int[] state, int bytes) {
    Json.require((long) state[1] + bytes <= Json.LIMIT, "Expanded GraphQL variables exceed 2 MB");
    state[1] += bytes;
  }

  static JsonNode visit(
    JsonNode value,
    Map<String, String> variables,
    int depth,
    int[] state
  ) throws Exception {
    Json.require(
      depth <= 32 && ++state[0] <= 10000,
      "GraphQL variables exceed 32 levels or 10,000 values"
    );
    if (value.isTextual()) {
      JsonNode text = Json.M.getNodeFactory().textNode(Json.interpolate(value.asText(), variables));
      budget(state, Json.M.writeValueAsBytes(text).length);
      return text;
    }
    if (value.isObject()) {
      budget(state, 2);
      ObjectNode result = Json.obj();
      var entries = value.fields();
      boolean comma = false;
      while (entries.hasNext()) {
        var entry = entries.next();
        budget(state, Json.M.writeValueAsBytes(entry.getKey()).length + 1 + (comma ? 1 : 0));
        result.set(entry.getKey(), visit(entry.getValue(), variables, depth + 1, state));
        comma = true;
      }
      return result;
    }
    if (value.isArray()) {
      budget(state, 2);
      ArrayNode result = Json.arr();
      boolean comma = false;
      for (JsonNode child : value) {
        if (comma) budget(state, 1);
        result.add(visit(child, variables, depth + 1, state));
        comma = true;
      }
      return result;
    }
    budget(state, Json.M.writeValueAsBytes(value).length);
    return value.deepCopy();
  }
}
