package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaDependencyShapeTest {

  String state(String schema, String data) throws Exception {
    return SchemaCheck.check(SchemaCheck.parse(schema), SchemaCheck.parse(data))
      .path("state")
      .asText();
  }

  @Test
  void malformedDeclarationsNeverPassByInstanceApplicability() throws Exception {
    for (String data : new String[] { "null", "[]", "7", "{}" })
      for (String schema : new String[] {
        "{\"dependentRequired\":{\"x\":[\"y\",\"y\"]}}",
        "{\"dependentRequired\":{\"x\":false}}",
        "{\"dependentRequired\":{\"x\":[7]}}",
        "{\"dependentSchemas\":{\"x\":7}}",
        "{\"$schema\":\"http://json-schema.org/draft-07/schema#\",\"dependencies\":{\"x\":[\"y\",\"y\"]}}",
      })
        assertEquals("incomplete", state(schema, data), schema + data);
  }

  @Test
  void validDeclarationsKeepConditionalBehaviorAndNumericNameKeys() throws Exception {
    String schema =
      "{\"dependentRequired\":{\"0\":[\"y\"],\"unused\":[]},\"dependentSchemas\":{\"flag\":false}}";
    assertEquals("passed", state(schema, "null"));
    assertEquals("passed", state(schema, "{}"));
    assertEquals("violated", state(schema, "{\"0\":1}"));
    assertEquals("passed", state(schema, "{\"0\":1,\"y\":null}"));
    assertEquals("violated", state(schema, "{\"flag\":1}"));
  }

  @Test
  void boundsAndPrivacyRemainValueFree() throws Exception {
    var schema = SchemaCheck.parse(
      "{\"dependentRequired\":{\"PRIVATE_TRIGGER\":[\"PRIVATE_VALUE\",\"PRIVATE_VALUE\"]}}"
    );
    var r = SchemaCheck.check(schema, SchemaCheck.parse("null"));
    assertEquals("incomplete", r.path("state").asText());
    assertFalse(r.toString().contains("PRIVATE_"));
    var many = Json.arr();
    for (int i = 0; i < 201; i++) many.add("p" + i);
    var deps = Json.obj();
    deps.set("x", many);
    schema = Json.obj();
    ((com.fasterxml.jackson.databind.node.ObjectNode) schema).set("dependentRequired", deps);
    assertEquals("incomplete", SchemaCheck.check(schema, Json.obj()).path("state").asText());
  }
}
