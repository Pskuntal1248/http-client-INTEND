package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaRecursiveTest {

  final String schema =
    "{\"type\":\"object\",\"required\":[\"name\"],\"properties\":{\"name\":{\"type\":\"string\"},\"children\":{\"type\":\"array\",\"items\":{\"$ref\":\"#\"}}}}";

  String state(String s, String d) throws Exception {
    return SchemaCheck.check(SchemaCheck.parse(s), SchemaCheck.parse(d)).path("state").asText();
  }

  @Test
  void rootRecursiveChildrenAndSiblingInstances() throws Exception {
    assertEquals(
      "passed",
      state(
        schema,
        "{\"name\":\"a\",\"children\":[{\"name\":\"b\",\"children\":[{\"name\":\"c\"}]},{\"name\":\"d\"}]}"
      )
    );
    var checked = SchemaCheck.check(
      SchemaCheck.parse(schema),
      SchemaCheck.parse("{\"name\":\"a\",\"children\":[{\"name\":2}]}")
    );
    assertEquals("violated", checked.path("state").asText());
    assertEquals("$/children/0/name", checked.path("issues").get(0).path("path").asText());
  }

  @Test
  void namedLocalRefProgressAndSameInstanceCycles() throws Exception {
    String s =
      "{\"$defs\":{\"node\":{\"type\":\"object\",\"required\":[\"n\"],\"properties\":{\"n\":{\"type\":\"integer\"},\"next\":{\"$ref\":\"#/$defs/node\"}}}},\"$ref\":\"#/$defs/node\"}";
    assertEquals("passed", state(s, "{\"n\":1,\"next\":{\"n\":2,\"next\":{\"n\":3}}}"));
    assertEquals("violated", state(s, "{\"n\":1,\"next\":{}}"));
    assertEquals("incomplete", state("{\"$ref\":\"#\"}", "{}"));
    assertEquals(
      "incomplete",
      state(
        "{\"$ref\":\"#/$defs/a\",\"$defs\":{\"a\":{\"$ref\":\"#/$defs/b\"},\"b\":{\"$ref\":\"#/$defs/a\"}}}",
        "{}"
      )
    );
  }

  @Test
  void recursionBoundsNestedResourcesAndRemoteStayIncomplete() throws Exception {
    String d = "{\"name\":\"leaf\"}";
    for (int n = 0; n < 35; n++) d = "{\"name\":\"n\",\"children\":[" + d + "]}";
    assertEquals("incomplete", state(schema, d));
    assertEquals(
      "incomplete",
      state(
        "{\"$defs\":{\"x\":{\"$id\":\"other\",\"type\":\"object\"}},\"$ref\":\"#/$defs/x\"}",
        "{}"
      )
    );
    assertEquals("incomplete", state("{\"$ref\":\"https://example.test/schema\"}", "{}"));
    assertEquals("incomplete", state("{\"$ref\":\"#missing\"}", "{}"));
  }
}
