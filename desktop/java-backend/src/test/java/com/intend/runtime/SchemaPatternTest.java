package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaPatternTest {

  String state(String s, String d) throws Exception {
    return SchemaCheck.check(SchemaCheck.parse(s), SchemaCheck.parse(d)).path("state").asText();
  }

  @Test
  void searchAnchorsClassesAndConjunction() throws Exception {
    assertEquals("passed", state("{\"pattern\":\"[A-Z]+\"}", "\"one-TWO\""));
    assertEquals("violated", state("{\"pattern\":\"^[A-Z]+$\"}", "\"one-TWO\""));
    assertEquals(
      "passed",
      state(
        "{\"patternProperties\":{\"^id\":{\"type\":\"integer\"}},\"additionalProperties\":false}",
        "{\"idA\":1}"
      )
    );
    assertEquals(
      "violated",
      state(
        "{\"properties\":{\"id\":{\"minimum\":2}},\"patternProperties\":{\"id\":{\"maximum\":1}}}",
        "{\"id\":2}"
      )
    );
    assertEquals(
      "violated",
      state(
        "{\"patternProperties\":{\"^id\":true},\"additionalProperties\":false}",
        "{\"other\":1}"
      )
    );
    assertEquals("passed", state("{\"pattern\":\"a\"}", "1"));
  }

  @Test
  void unsupportedNeverChoosesAdditionalPropertiesOrPasses() throws Exception {
    for (String p : new String[] { "(?=x)", "[", "\\d+", "(x)\\1", "東京", "a".repeat(1025) })
      assertEquals("incomplete", state(Json.obj().put("pattern", p).toString(), "\"x\""));
    assertEquals("incomplete", state("{\"pattern\":\".\"}", "\"東京\""));
    assertEquals("incomplete", state("{\"pattern\":\"x$\"}", "\"x\\n\""));
    assertEquals(
      "incomplete",
      state("{\"patternProperties\":{\"(?=x)\":false},\"additionalProperties\":false}", "{\"x\":1}")
    );
    assertEquals(
      "incomplete",
      state("{\"patternProperties\":{\"^x\":true},\"additionalProperties\":false}", "{\"東京\":1}")
    );
  }

  @Test
  void nestedQuantifiersBoundAndValuePrivacy() throws Exception {
    long start = System.nanoTime();
    assertEquals(
      "violated",
      state("{\"pattern\":\"^(a+)+$\"}", Json.M.writeValueAsString("a".repeat(200000) + "!"))
    );
    assertTrue((System.nanoTime() - start) / 1000000 < 3000);
    var r = SchemaCheck.check(
      SchemaCheck.parse("{\"pattern\":\"^x$\"}"),
      SchemaCheck.parse("\"PRIVATE\"")
    );
    assertFalse(r.toString().contains("PRIVATE"));
    assertTrue(r.has("patternNote"));
    assertEquals("incomplete", state("{\"pattern\":\"a{999999}\"}", "\"a\""));
  }

  @Test
  void cumulativeBudgetAndPosixSyntaxRefuse() throws Exception {
    assertEquals("incomplete", state("{\"pattern\":\"[[:alpha:]]\"}", "\"abc\""));
    var schema = Json.obj().set("items", Json.obj().put("pattern", "a"));
    var rows = Json.arr();
    for (int i = 0; i < 6; i++) rows.add("a".repeat(200000));
    assertEquals("incomplete", SchemaCheck.check(schema, rows).path("state").asText());
  }
}
