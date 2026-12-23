package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaCheckTest {

  String state(String s, String d) throws Exception {
    return SchemaCheck.check(Json.parse(s), Json.parse(d)).path("state").asText();
  }

  @Test
  void objectArrayExactNumericAndRefs() throws Exception {
    assertEquals(
      "passed",
      state(
        "{\"type\":\"object\",\"required\":[\"n\"],\"properties\":{\"n\":{\"$ref\":\"#/$defs/n\"}},\"$defs\":{\"n\":{\"type\":\"integer\",\"minimum\":9007199254740993}}}",
        "{\"n\":9007199254740993}"
      )
    );
    assertEquals("violated", state("{\"type\":\"number\",\"minimum\":4}", "3"));
    assertEquals("violated", state("{\"type\":\"array\",\"items\":{\"type\":\"string\"}}", "[3]"));
  }

  @Test
  void unsupportedAndCyclesNeverPass() throws Exception {
    assertEquals("incomplete", state("{\"pattern\":\"(?=x)\"}", "\"x\""));
    assertEquals("incomplete", state("{\"$ref\":\"#/x\",\"x\":{\"$ref\":\"#/x\"}}", "3"));
    assertEquals("incomplete", state("{\"not\":{\"unknown\":true}}", "3"));
  }

  @Test
  void compositionsAndTypeMismatch() throws Exception {
    assertEquals("passed", state("{\"anyOf\":[{\"type\":\"string\"},{\"type\":\"number\"}]}", "3"));
    assertEquals("violated", state("{\"oneOf\":[{},{}]}", "3"));
    assertEquals("violated", state("false", "null"));
  }

  @Test
  void wiredAssertionsAndInvalidSchemas() throws Exception {
    var a = Json.arr().add(
      Json.obj()
        .put("target", "body")
        .put("operator", "schema")
        .put("expected", "{\"type\":\"object\",\"required\":[\"id\"]}")
    );
    assertTrue(Engine.evaluate(a, 200, "{\"id\":1}", 1).get(0).path("passed").asBoolean());
    assertFalse(Engine.evaluate(a, 200, "{}", 1).get(0).path("passed").asBoolean());
    a.get(0).deepCopy();
    assertFalse(Engine.evaluate(a, 200, "not json", 1).get(0).path("passed").asBoolean());
  }

  @Test
  void propertyNamesChecksNamesNotValuesAndUnicode() throws Exception {
    assertEquals(
      "passed",
      state("{\"propertyNames\":{\"minLength\":2,\"maxLength\":3}}", "{\"ab\":false,\"🙂a\":42}")
    );
    assertEquals(
      "violated",
      state("{\"propertyNames\":{\"enum\":[\"allowed\"]}}", "{\"blocked\":\"allowed\"}")
    );
    assertEquals("passed", state("{\"propertyNames\":false}", "{}"));
    assertEquals("violated", state("{\"propertyNames\":false}", "{\"x\":1}"));
    assertEquals("passed", state("{\"propertyNames\":false}", "[1]"));
    assertEquals("incomplete", state("{\"propertyNames\":{\"pattern\":\"(?=x)\"}}", "{\"x\":1}"));
    var r = SchemaCheck.check(
      Json.parse("{\"propertyNames\":{\"maxLength\":1}}"),
      Json.parse("{\"a/b~c\":\"private-value\"}")
    );
    assertEquals("$/a~1b~0c", r.at("/issues/0/path").asText());
    assertFalse(r.toString().contains("private-value"));
  }

  @Test
  void propertyNamesLocalRefAndUnknownStructure() throws Exception {
    assertEquals(
      "passed",
      state(
        "{\"$defs\":{\"key\":{\"type\":\"string\",\"const\":\"id\"}},\"propertyNames\":{\"$ref\":\"#/$defs/key\"}}",
        "{\"id\":3}"
      )
    );
    assertEquals("incomplete", state("{\"propertyNames\":42}", "{\"x\":1}"));
    assertEquals("violated", state("{\"propertyNames\":{\"type\":\"integer\"}}", "{\"1\":1}"));
  }

  @Test
  void explicitDraft07TuplesAdditionalItemsAndDialectQualification() throws Exception {
    String base =
      "{\"$schema\":\"http://json-schema.org/draft-07/schema#\",\"items\":[{\"type\":\"string\"},{\"type\":\"integer\"}],\"additionalItems\":false}";
    assertEquals("passed", state(base, "[\"a\",2]"));
    assertEquals("passed", state(base, "[]"));
    assertEquals("violated", state(base, "[2]"));
    assertEquals("violated", state(base, "[\"a\",2,3]"));
    assertEquals("incomplete", state("{\"items\":[{}]}", "[]"));
    assertEquals(
      "incomplete",
      state("{\"$schema\":\"https://unknown.invalid/schema\",\"type\":\"string\"}", "1")
    );
    assertEquals(
      "passed",
      state(
        "{\"$schema\":\"https://json-schema.org/draft/2020-12/schema\",\"prefixItems\":[{\"type\":\"integer\"}],\"items\":false}",
        "[1]"
      )
    );
    assertEquals(
      "violated",
      state(
        "{\"$schema\":\"https://json-schema.org/draft/2020-12/schema\",\"prefixItems\":[{}],\"items\":false}",
        "[1,2]"
      )
    );
  }
}
