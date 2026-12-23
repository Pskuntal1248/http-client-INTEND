package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class AiOutputFormatTest {

  @Test
  void exactOptionalPayloadAndRefusals() {
    var ai = Json.obj();
    var p = Json.obj();
    var messages = Json.arr().add(
      Json.obj().put("role", "user").put("content", "Return JSON object")
    );
    AiOutputFormat.apply("custom", ai, messages, p);
    assertFalse(p.has("response_format"));
    ai.put("outputFormat", "json_object");
    AiOutputFormat.apply("custom", ai, messages, p);
    assertEquals("json_object", p.at("/response_format/type").asText());
    assertThrows(Exception.class, () ->
      AiOutputFormat.apply("anthropic", ai, messages, Json.obj())
    );
    assertThrows(Exception.class, () -> AiOutputFormat.apply("gemini", ai, messages, Json.obj()));
    assertThrows(Exception.class, () ->
      AiOutputFormat.apply(
        "custom",
        ai,
        Json.arr().add(Json.obj().put("content", "plain")),
        Json.obj()
      )
    );
    ai.put("outputFormat", "default");
    AiOutputFormat.apply("anthropic", ai, messages, Json.obj());
  }

  @Test
  void independentOutputCheckNotSchema() {
    assertTrue(AiOutputFormat.inspect("{\"secret\":\"private\"}").path("passed").asBoolean());
    for (String text : new String[] { "[]", "null", "42", "bad", "{} extra", "{\"x\":1,\"x\":2}" })
      assertFalse(AiOutputFormat.inspect(text).path("passed").asBoolean(), text);
    assertFalse(AiOutputFormat.inspect("{\"secret\":\"private\"}").toString().contains("private"));
  }
}
