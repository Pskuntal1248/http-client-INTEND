package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class JsonPathAssertionTest {

  com.fasterxml.jackson.databind.JsonNode test(String body, String query, String expected) {
    return Engine.evaluate(
      Json.arr().add(
        Json.obj().put("target", query).put("operator", "jsonpathEquals").put("expected", expected)
      ),
      200,
      body,
      1
    ).get(0);
  }

  @Test
  void orderedExactSelectionsAndEmpty() throws Exception {
    String b = "{\"a\":[1,null,9007199254740993,1.0000000000000000001]}";
    assertTrue(
      test(b, "$.a[::-1]", "[1.0000000000000000001,9007199254740993,null,1]")
        .path("passed")
        .asBoolean()
    );
    assertFalse(test(b, "$.a[-2]", "[9007199254740992]").path("passed").asBoolean());
    assertTrue(test(b, "$.missing", "[]").path("passed").asBoolean());
    assertTrue(test(b, "$.a[1]", "[null]").path("passed").asBoolean());
    assertFalse(test(b, "$.a[*]", "[1]").path("passed").asBoolean());
    assertEquals(
      "violated",
      test(b, "$.a[-1]", "[1.0000000000000000002]").path("assertionResult").path("state").asText()
    );
  }

  @Test
  void invalidNeverPassesOrReturnsResponseValues() {
    for (String[] c : new String[][] {
      { "private invalid", "$", "[]" },
      { "{}", "$...x", "[]" },
      { "{}", "$", "{}" },
      { "{}", "$", "[1]trailing" },
    }) {
      var r = test(c[0], c[1], c[2]);
      assertFalse(r.path("passed").asBoolean());
      assertEquals("incomplete", r.path("assertionResult").path("state").asText());
      assertFalse(r.path("assertionResult").toString().contains("private invalid"));
    }
    String many = "[" + "1,".repeat(1000) + "1]";
    assertFalse(test(many, "$[*]", "[]").path("passed").asBoolean());
  }

  @Test
  void comparisonBoundsNeverFakePass() {
    String deep = "[".repeat(40) + "1" + "]".repeat(40);
    assertEquals(
      "incomplete",
      test(deep, "$", "[" + deep + "]")
        .path("assertionResult")
        .path("state")
        .asText()
    );
  }

  @Test
  void descendantsAndUnionAssertionsUseSameOrderedSemantics() {
    assertTrue(
      test("{\"a\":{\"id\":1},\"b\":{\"id\":2}}", "$..id", "[1,2]").path("passed").asBoolean()
    );
    assertTrue(test("[0,1,2]", "$[2,0,2]", "[2,0,2]").path("passed").asBoolean());
    assertFalse(test("[0,1,2]", "$[2,0,2]", "[0,2]").path("passed").asBoolean());
  }
}
