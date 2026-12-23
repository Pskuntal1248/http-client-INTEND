package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaApplicatorShapeTest {

  @Test
  void nonApplicableSchemaValuedKeywordsCannotSilentlyPass() throws Exception {
    for (String key : new String[] {
      "additionalProperties",
      "contains",
      "propertyNames",
      "not",
      "if",
      "then",
      "else",
    }) {
      var s = Json.obj().put(key, 42);
      assertEquals(
        "incomplete",
        SchemaCheck.check(s, SchemaCheck.parse("null")).path("state").asText(),
        key
      );
    }
  }

  @Test
  void uniquenessRequiresBooleanEvenForObjects() throws Exception {
    assertEquals(
      "incomplete",
      SchemaCheck.check(SchemaCheck.parse("{\"uniqueItems\":\"PRIVATE\"}"), SchemaCheck.parse("{}"))
        .path("state")
        .asText()
    );
    assertEquals(
      "passed",
      SchemaCheck.check(
        SchemaCheck.parse(
          "{\"uniqueItems\":true,\"additionalProperties\":false,\"contains\":true}"
        ),
        SchemaCheck.parse("null")
      )
        .path("state")
        .asText()
    );
  }
}
