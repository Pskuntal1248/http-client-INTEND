package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaPointerResourceTest {

  String state(String schema) throws Exception {
    return SchemaCheck.check(SchemaCheck.parse(schema), SchemaCheck.parse("1"))
      .path("state")
      .asText();
  }

  @Test
  void pointerCannotBypassNestedResourceAncestor() throws Exception {
    String s =
      "{\"$defs\":{\"embedded\":{\"$id\":\"https://example.test/embedded\",\"$defs\":{\"x\":{\"type\":\"integer\"}}}},\"$ref\":\"#/$defs/embedded/$defs/x\"}";
    assertEquals("incomplete", state(s));
    assertEquals(
      "incomplete",
      state(s.replace("#/$defs/embedded/$defs/x", "#%2F$defs%2Fembedded%2F$defs%2Fx"))
    );
    assertEquals("passed", state(s.replace("\"$id\":\"https://example.test/embedded\",", "")));
  }

  @Test
  void explicitNestedDialectIsConservativelyNotBypassed() throws Exception {
    String s =
      "{\"$defs\":{\"embedded\":{\"$schema\":\"http://json-schema.org/draft-07/schema#\",\"$defs\":{\"x\":true}}},\"$ref\":\"#/$defs/embedded/$defs/x\"}";
    assertEquals("incomplete", state(s));
    assertEquals(
      "incomplete",
      state(
        s.replace(
          "http://json-schema.org/draft-07/schema#",
          "https://json-schema.org/draft/2020-12/schema"
        )
      )
    );
  }

  @Test
  void siblingEmbeddedResourcesDoNotBlockUnrelatedPointer() throws Exception {
    assertEquals(
      "passed",
      state(
        "{\"$id\":\"https://example.test/root\",\"$defs\":{\"unused\":{\"$id\":\"other\"},\"x\":true},\"$ref\":\"#/$defs/x\"}"
      )
    );
  }
}
