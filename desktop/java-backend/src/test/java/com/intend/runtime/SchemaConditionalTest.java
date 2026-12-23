package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaConditionalTest {

  String state(String schema, String value) throws Exception {
    return Json.text(
      SchemaCheck.check(SchemaCheck.parse(schema), SchemaCheck.parse(value)),
      "state"
    );
  }

  @Test
  void exactThenElseAndIgnoredBranches() throws Exception {
    String schema =
      "{\"if\":{\"properties\":{\"kind\":{\"const\":\"a\"}},\"required\":[\"kind\"]},\"then\":{\"required\":[\"a\"]},\"else\":{\"required\":[\"b\"]}}";
    assertEquals("passed", state(schema, "{\"kind\":\"a\",\"a\":1}"));
    assertEquals("violated", state(schema, "{\"kind\":\"a\",\"b\":1}"));
    assertEquals("passed", state(schema, "{\"kind\":\"b\",\"b\":1}"));
    assertEquals("violated", state(schema, "{}"));
    assertEquals("passed", state("{\"then\":false,\"else\":false}", "{}"));
    assertEquals("passed", state("{\"if\":false,\"then\":false}", "{}"));
    assertEquals("passed", state("{\"if\":true,\"else\":false}", "{}"));
  }

  @Test
  void unsupportedConditionNeverSelectsFalsePassAndDefiniteFailureSelectsElse() throws Exception {
    assertEquals(
      "incomplete",
      state("{\"if\":{\"format\":\"email\"},\"then\":false,\"else\":true}", "\"anything\"")
    );
    assertEquals("passed", state("{\"if\":{\"format\":\"email\"}}", "\"anything\""));
    assertEquals(
      "violated",
      state("{\"if\":{\"type\":\"integer\",\"format\":\"x\"},\"else\":false}", "\"string\"")
    );
  }

  @Test
  void dependentSchemasWholeInstanceAndBounds() throws Exception {
    String schema = "{\"dependentSchemas\":{\"card\":{\"required\":[\"address\"]}}}";
    assertEquals("passed", state(schema, "{}"));
    assertEquals("violated", state(schema, "{\"card\":1}"));
    assertEquals("passed", state(schema, "{\"card\":1,\"address\":\"private-value\"}"));
    assertEquals("passed", state(schema, "[]"));
    assertEquals("incomplete", state("{\"dependentSchemas\":[]}", "{}"));
    String nested = "true";
    for (int i = 0; i < 40; i++) nested = "{\"if\":true,\"then\":" + nested + "}";
    assertEquals("incomplete", state(nested, "{}"));
  }
}
