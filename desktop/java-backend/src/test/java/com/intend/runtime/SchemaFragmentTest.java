package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaFragmentTest {

  String state(String ref, String data) throws Exception {
    var s = SchemaCheck.parse(
      "{\"$defs\":{\"a b\":{\"type\":\"integer\"},\"a+b\":{\"type\":\"string\"},\"é\":{\"type\":\"boolean\"},\"a/b\":false,\"%20\":true}}"
    );
    ((com.fasterxml.jackson.databind.node.ObjectNode) s).put("$ref", ref);
    return SchemaCheck.check(s, SchemaCheck.parse(data)).path("state").asText();
  }

  @Test
  void utf8PercentSpaceAndPlusAreNotFormDecoding() throws Exception {
    assertEquals("passed", state("#/$defs/a%20b", "1"));
    assertEquals("violated", state("#/$defs/a%20b", "\"PRIVATE_FRAGMENT_DATA\""));
    assertEquals("passed", state("#/$defs/a+b", "\"x\""));
    assertEquals("passed", state("#/$defs/a%2Bb", "\"x\""));
    assertEquals("passed", state("#/$defs/%C3%A9", "true"));
    assertEquals("passed", state("#/$defs/%c3%a9", "false"));
  }

  @Test
  void decodeOnceBeforePointerEscapesAndRejectMalformedUtf8() throws Exception {
    assertEquals("violated", state("#/$defs/a%7E1b", "null"));
    assertEquals("passed", state("#/$defs/%2520", "null"));
    for (String ref : new String[] {
      "#/$defs/%",
      "#/$defs/%2",
      "#/$defs/%GG",
      "#/$defs/%C0%AF",
      "#/$defs/%ED%A0%80",
      "#/$defs/%FF",
      "#anchor",
      "https://example.test/#/$defs/a%20b",
    })
      assertEquals("incomplete", state(ref, "null"));
  }

  @Test
  void encodedDelimitersAndEquivalentCycleRemainBounded() throws Exception {
    assertEquals("passed", state("#%2F$defs%2Fa%20b", "3"));
    var s = SchemaCheck.parse(
      "{\"$ref\":\"#%2F$defs%2Fx\",\"$defs\":{\"x\":{\"$ref\":\"#/$defs/x\"}}}"
    );
    assertEquals(
      "incomplete",
      SchemaCheck.check(s, SchemaCheck.parse("{}")).path("state").asText()
    );
  }
}
