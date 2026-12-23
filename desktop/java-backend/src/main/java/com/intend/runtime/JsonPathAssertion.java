package com.intend.runtime;

import com.fasterxml.jackson.databind.JsonNode;

final class JsonPathAssertion {

  static boolean equal(JsonNode a, JsonNode b, int depth, int[] work) {
    Json.require(depth <= 32 && ++work[0] <= 10000, "JSON selection comparison bound");
    if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue()) == 0;
    if (a.isArray() && b.isArray()) {
      if (a.size() != b.size()) return false;
      for (int i = 0; i < a.size(); i++) if (
        !equal(a.get(i), b.get(i), depth + 1, work)
      ) return false;
      return true;
    }
    if (a.isObject() && b.isObject()) {
      if (a.size() != b.size()) return false;
      var fields = a.fields();
      while (fields.hasNext()) {
        var f = fields.next();
        if (
          !b.has(f.getKey()) || !equal(f.getValue(), b.get(f.getKey()), depth + 1, work)
        ) return false;
      }
      return true;
    }
    return a.equals(b);
  }
}
