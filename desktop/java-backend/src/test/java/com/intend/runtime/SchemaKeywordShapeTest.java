package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaKeywordShapeTest {

  String state(String schema, String data) throws Exception {
    return SchemaCheck.check(SchemaCheck.parse(schema), SchemaCheck.parse(data))
      .path("state")
      .asText();
  }

  @Test
  void keywordShapesCheckedEvenOnNonApplicableInstanceTypes() throws Exception {
    for (String s : new String[] {
      "{\"minItems\":-1}",
      "{\"maxLength\":1.5}",
      "{\"minimum\":\"PRIVATE\"}",
      "{\"multipleOf\":0}",
      "{\"properties\":[]}",
      "{\"$defs\":false}",
      "{\"dependentSchemas\":[]}",
      "{\"required\":[\"x\",\"x\"]}",
    })
      assertEquals("incomplete", state(s, "null"));
  }

  @Test
  void validNonApplicableKeywordsAndUniqueRequiredNames() throws Exception {
    assertEquals(
      "passed",
      state("{\"minItems\":0,\"multipleOf\":2,\"properties\":{},\"required\":[\"x\"]}", "null")
    );
    assertEquals("passed", state("{\"enum\":[1,1.0]}", "1"));
    assertEquals("passed", state("{\"required\":[]}", "{}"));
  }

  @Test
  void boundAndValuePrivacyRemainVisible() throws Exception {
    var r = SchemaCheck.check(
      SchemaCheck.parse("{\"minimum\":\"PRIVATE_LIMIT\"}"),
      SchemaCheck.parse("null")
    );
    assertFalse(r.toString().contains("PRIVATE_LIMIT"));
  }
}
