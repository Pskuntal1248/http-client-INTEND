package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class AiSamplingTest {

  @Test
  void explicitOnlySingleFieldAndAdapterRefusal() {
    var ai = Json.obj();
    var p = Json.obj();
    AiSampling.apply("anthropic", ai, p);
    assertTrue(p.isEmpty());
    ai.set("sampling", Json.obj().put("kind", "temperature").put("value", 0.2));
    AiSampling.apply("custom", ai, p);
    assertEquals(0.2, p.path("temperature").asDouble());
    assertFalse(p.has("top_p"));
    assertThrows(Exception.class, () -> AiSampling.apply("anthropic", ai, Json.obj()));
    assertThrows(Exception.class, () -> AiSampling.apply("gemini", ai, Json.obj()));
  }

  @Test
  void requestValidationBoundsAndUnknownFields() {
    var r = Json.empty().deepCopy();
    var req = Json.obj()
      .put("id", "a")
      .put("name", "AI")
      .put("collection", "C")
      .put("protocol", "ai")
      .put("method", "POST")
      .put("url", "http://localhost")
      .put("body", "hello")
      .put("variables", "{}");
    for (String k : new String[] { "headers", "params", "captures", "assertions" })
      req.set(k, Json.arr());
    req.set("auth", Json.obj().put("kind", "none"));
    var ai = Json.obj()
      .put("provider", "custom")
      .put("model", "fixture")
      .put("system", "")
      .put("maxOutputTokens", 1);
    req.set("ai", ai);
    for (String kind : new String[] { "temperature", "top_p" }) {
      ai.set("sampling", Json.obj().put("kind", kind).put("value", 0));
      Json.validateRequest(req);
      ((com.fasterxml.jackson.databind.node.ObjectNode) ai.path("sampling")).put(
        "value",
        kind.equals("temperature") ? 2 : 1
      );
      Json.validateRequest(req);
      ((com.fasterxml.jackson.databind.node.ObjectNode) ai.path("sampling")).put("value", 2.1);
      assertThrows(Exception.class, () -> Json.validateRequest(req));
    }
    ai.set(
      "sampling",
      Json.obj().put("kind", "temperature").put("value", 0.2).put("secret", "bad")
    );
    assertThrows(Exception.class, () -> Json.validateRequest(req));
  }
}
