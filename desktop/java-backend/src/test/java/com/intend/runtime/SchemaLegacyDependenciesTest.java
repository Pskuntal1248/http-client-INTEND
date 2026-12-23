package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaLegacyDependenciesTest {

  String state(String schema, String data) throws Exception {
    return Json.text(
      SchemaCheck.check(SchemaCheck.parse(schema), SchemaCheck.parse(data)),
      "state"
    );
  }

  String legacy(String schema) {
    return "{\"$schema\":\"http://json-schema.org/draft-07/schema#\"," + schema + "}";
  }

  @Test
  void propertyAndSchemaDependencies() throws Exception {
    String s = legacy(
      "\"dependencies\":{\"card\":[\"address\"],\"address\":{\"required\":[\"zip\"]}}"
    );
    assertEquals("passed", state(s, "{}"));
    assertEquals("violated", state(s, "{\"card\":1}"));
    assertEquals("violated", state(s, "{\"card\":1,\"address\":1}"));
    assertEquals("passed", state(s, "{\"card\":1,\"address\":1,\"zip\":1}"));
    assertEquals("passed", state(s, "[]"));
    assertEquals("violated", state(legacy("\"dependencies\":{\"card\":false}"), "{\"card\":1}"));
  }

  @Test
  void explicitDialectAndMalformedNeverPass() throws Exception {
    assertEquals("incomplete", state("{\"dependencies\":{\"x\":[\"y\"]}}", "{}"));
    for (String deps : new String[] { "[]", "{\"x\":[]}", "{\"x\":[\"y\",\"y\"]}", "{\"x\":7}" })
      assertEquals("incomplete", state(legacy("\"dependencies\":" + deps), "{}"));
  }

  @Test
  void draft07RefIgnoresSiblingsButModernEvaluatesThem() throws Exception {
    String body =
      "\"$ref\":\"#/definitions/x\",\"definitions\":{\"x\":true},\"type\":\"string\",\"unknownSibling\":true";
    assertEquals("passed", state(legacy(body), "7"));
    assertEquals("violated", state("{" + body + "}", "7"));
    assertEquals("incomplete", state(legacy("\"$ref\":\"#/missing\",\"type\":\"string\""), "7"));
  }
}
