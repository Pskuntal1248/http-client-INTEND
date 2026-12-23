package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class JsonPathFilterTest {

  static final String BODY =
    "{\"items\":[{\"price\":2,\"name\":\"a]b\",\"enabled\":false,\"nullable\":null},{\"price\":10,\"name\":\"b\",\"enabled\":true},{\"name\":\"c\"}],\"object\":{\"a\":{\"price\":3},\"b\":{\"price\":20}}}";

  @Test
  void numericStringBooleanNullExistsAndObjectChildren() throws Exception {
    assertEquals(1, count("$.items[?(@.price < 10)]"));
    assertEquals(2, count("$.items[?@.price >= 2]"));
    assertEquals(2, count("$.items[?(@.enabled)]"));
    assertEquals(1, count("$.items[?(@.enabled == false)]"));
    assertEquals(1, count("$.items[?(@.nullable == null)]"));
    assertEquals(2, count("$.items[?(@.nullable != null)]"));
    assertEquals(1, count("$.items[?(@.name == \"a]b\")]"));
    assertEquals(1, count("$.object[?(@.price <= 3)]"));
    assertTrue(
      ResponseQuery.inspect(BODY, "jsonpath", "$.items[?(@.price == 2.0)].name")
        .path("output")
        .asText()
        .contains("a]b")
    );
  }

  @Test
  void rejectsGeneralProgramsAndNestedSelectors() {
    for (String q : new String[] {
      "$.items[?(@.price =~ /x/)]",
      "$.items[?(@.price < Math.random())]",
      "$.items[?(@.x == [])]",
      "$.items[?(@.x == {})]",
      "$.items[?(@.x == \"unclosed)]",
    })
      assertThrows(Exception.class, () -> ResponseQuery.inspect(BODY, "jsonpath", q), q);
  }

  @Test
  void typedComparisonsMissingAndUnicodeOrder() throws Exception {
    assertFalse(JsonPathFilter.parse("?@.x < 2").test(Json.parse("{\"x\":\"1\"}")));
    assertTrue(JsonPathFilter.parse("?@.x != 2").test(Json.parse("{}")));
    assertTrue(JsonPathFilter.parse("?@.x").test(Json.parse("{\"x\":null}")));
    assertEquals(0, JsonPathFilter.compareUnicode("same", "same"));
    assertTrue(JsonPathFilter.compareUnicode("\uE000", "\uD800\uDC00") < 0);
    assertThrows(Exception.class, () -> JsonPathFilter.parse("?@.a.b.c.d.e.f.g.h.i == 1"));
  }

  @Test
  void logicalPrecedenceGroupingNegationAndLiterals() throws Exception {
    assertEquals(1, count("$.items[?(@.price < 10 && @.enabled == false)].name"));
    assertEquals(2, count("$.items[?(@.price < 10 || @.price == 10 && @.enabled == true)]"));
    assertEquals(0, count("$.items[?((@.price < 10 || @.price == 10) && @.enabled == null)]"));
    assertEquals(1, count("$.items[?(!@.price)]"));
    assertEquals(1, count("$.items[?(!(@.enabled == false || !@.price))]"));
    assertTrue(
      JsonPathFilter.parse("?@.x == \"a&&b||c)\"").test(Json.parse("{\"x\":\"a&&b||c)\"}"))
    );
    assertTrue(JsonPathFilter.parse("?@.x != 2 && !@.y").test(Json.parse("{}")));
  }

  @Test
  void logicalBoundsAndMalformedReject() {
    for (String q : new String[] {
      "?@.x &&",
      "?|| @.x",
      "?@.x & @.y",
      "?@.x || process()",
      "?(@.x",
      "?@.x)",
      "?!!!!!!!!!@.x",
      "?(((((((((@.x)))))))))",
      "?" + String.join(" || ", java.util.Collections.nCopies(18, "@.x")),
    })
      assertThrows(Exception.class, () -> JsonPathFilter.parse(q), q);
  }

  static int count(String q) throws Exception {
    return ResponseQuery.inspect(BODY, "jsonpath", q).path("count").asInt();
  }
}
