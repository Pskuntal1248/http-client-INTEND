package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaPointerArrayTest {

  String state(String schema, String data) throws Exception {
    return SchemaCheck.check(SchemaCheck.parse(schema), SchemaCheck.parse(data))
      .path("state")
      .asText();
  }

  @Test
  void traversesArraySchemaAndUsesExactIndex() throws Exception {
    String s =
      "{\"$defs\":{\"choices\":{\"anyOf\":[{\"type\":\"string\"},{\"type\":\"integer\"}]}},\"$ref\":\"#/$defs/choices/anyOf/1\"}";
    assertEquals("passed", state(s, "2"));
    assertEquals("violated", state(s, "\"PRIVATE_VALUE\""));
    for (String token : new String[] { "01", "-", "+1", "1.0", "2", "999999999999999999999", "" })
      assertEquals("incomplete", state(s.replace("anyOf/1", "anyOf/" + token), "2"));
  }

  @Test
  void objectNumericKeysAndEscapesRemainExact() throws Exception {
    String s =
      "{\"$defs\":{\"01\":{\"type\":\"integer\"},\"a/b~c\":{\"type\":\"string\"}},\"$ref\":\"#/$defs/01\"}";
    assertEquals("passed", state(s, "1"));
    assertEquals("passed", state(s.replace("#/$defs/01", "#/$defs/a~1b~0c"), "\"yes\""));
    assertEquals("incomplete", state(s.replace("#/$defs/01", "#/$defs/a~2b"), "1"));
  }

  @Test
  void arraysCanContainBooleanSchemasAndCyclesDoNotPass() throws Exception {
    String s = "{\"$defs\":{\"x\":{\"allOf\":[true,false]}},\"$ref\":\"#/$defs/x/allOf/1\"}";
    assertEquals("violated", state(s, "null"));
    assertEquals("passed", state(s.replace("allOf/1", "allOf/0"), "null"));
    assertEquals(
      "incomplete",
      state(
        "{\"$defs\":{\"x\":{\"allOf\":[{\"$ref\":\"#/$defs/x/allOf/0\"}]}},\"$ref\":\"#/$defs/x/allOf/0\"}",
        "{}"
      )
    );
  }
}
