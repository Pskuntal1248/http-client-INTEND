package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class ResponseQueryTest {

  @Test
  void jsonFieldsArraysQuotedKeysAndWildcards() throws Exception {
    String b = "{\"data\":[{\"name\":\"one\"},{\"name\":\"two\"}],\"x.y\":3}";
    assertEquals(2, ResponseQuery.inspect(b, "jsonpath", "$.data[*].name").path("count").asInt());
    assertTrue(
      ResponseQuery.inspect(b, "jsonpath", "$.data[1].name").path("output").asText().contains("two")
    );
    assertTrue(
      ResponseQuery.inspect(b, "jsonpath", "$['x.y']").path("output").asText().contains("3")
    );
    assertEquals(0, ResponseQuery.inspect(b, "jsonpath", "$.missing").path("count").asInt());
  }

  @Test
  void rejectsScriptsMalformedDescentAndManyMatches() {
    for (String q : new String[] { "$...name", "$.data[?(@.x())]", "$[foo()]" })
      assertThrows(Exception.class, () -> ResponseQuery.inspect("{}", "jsonpath", q));
    String b = "[" + "1,".repeat(1000) + "1]";
    assertThrows(Exception.class, () -> ResponseQuery.inspect(b, "jsonpath", "$[*]"));
  }

  @Test
  void xpathElementAttributeAndIndex() throws Exception {
    String b = "<root><item id='a'>one</item><item id='b'>two</item></root>";
    assertEquals(2, ResponseQuery.inspect(b, "xpath", "/root/item").path("count").asInt());
    assertTrue(
      ResponseQuery.inspect(b, "xpath", "/root/item[2]/@id").path("output").asText().contains("b")
    );
  }

  @Test
  void blocksExternalEntitiesAndGeneralXPath() {
    String xml = "<!DOCTYPE x [<!ENTITY secret SYSTEM 'file:///etc/passwd'>]><x>&secret;</x>";
    assertThrows(Exception.class, () -> ResponseQuery.inspect(xml, "xpath", "/x"));
    for (String q : new String[] {
      "/root/..",
      "/root/item[text()='x']",
      "string(/root)",
      "/root/namespace::*",
    })
      assertThrows(Exception.class, () -> ResponseQuery.inspect("<root/>", "xpath", q));
  }

  @Test
  void quotedKeysAllowBracketsEmptyUnicodeAndEscapes() throws Exception {
    var root = Json.obj();
    root.put("", 1).put("a]b", 2).put("a'b", 3).put("line\n", 4).put("雪", 5).put("a\\b", 6);
    String b = root.toString();
    String[] queries = {
      "$['']",
      "$[\"a]b\"]",
      "$['a\\'b']",
      "$[\"line\\n\"]",
      "$[\"\\u96ea\"]",
      "$[\"a\\\\b\"]",
    };
    for (int n = 0; n < queries.length; n++) assertEquals(
      n + 1,
      Json.parse(ResponseQuery.inspect(b, "jsonpath", queries[n]).path("output").asText())
        .get(0)
        .asInt(),
      queries[n]
    );
    for (String q : new String[] { "$['x'", "$['x'junk]", "$['a\\q']", "$[\"\\uXXXX\"]" })
      assertThrows(Exception.class, () -> ResponseQuery.inspect(b, "jsonpath", q));
  }

  @Test
  void boundedForwardArraySlices() throws Exception {
    String body = "{\"a\":[0,1,2,3,4]}";
    assertEquals(
      "[ 1, 3 ]",
      ResponseQuery.inspect(body, "jsonpath", "$.a[1:5:2]").path("output").asText()
    );
    assertEquals(5, ResponseQuery.inspect(body, "jsonpath", "$.a[:]").path("count").asInt());
    assertEquals(2, ResponseQuery.inspect(body, "jsonpath", "$.a[:2]").path("count").asInt());
    assertEquals(0, ResponseQuery.inspect(body, "jsonpath", "$.a[4:2]").path("count").asInt());
    for (String q : new String[] { "$.a[::x]", "$.a[1:2:3:4]" })
      assertThrows(Exception.class, () -> ResponseQuery.inspect(body, "jsonpath", q));
  }

  @Test
  void signedIndicesReverseSlicesAndZeroStep() throws Exception {
    String b = "[0,1,2,3,4,5,6]";
    String[][] cases = {
      { "$[-1]", "[6]" },
      { "$[-7]", "[0]" },
      { "$[-8]", "[]" },
      { "$[7]", "[]" },
      { "$[::-1]", "[6,5,4,3,2,1,0]" },
      { "$[5:1:-2]", "[5,3]" },
      { "$[-3:]", "[4,5,6]" },
      { "$[:-1]", "[0,1,2,3,4,5]" },
      { "$[:-1:-1]", "[]" },
      { "$[99:-99:-3]", "[6,3,0]" },
      { "$[::0]", "[]" },
      { "$[1:5:]", "[1,2,3,4]" },
      { "$[-999999:999999:999999]", "[0]" },
    };
    for (var c : cases)
      assertEquals(
        Json.parse(c[1]),
        Json.parse(ResponseQuery.inspect(b, "jsonpath", c[0]).path("output").asText()),
        c[0]
      );
    assertEquals(0, ResponseQuery.inspect("{}", "jsonpath", "$[::-1]").path("count").asInt());
    for (String q : new String[] { "$[-0]", "$[-1000000]", "$[::1000000]", "$[--1]", "$[1.5]" })
      assertThrows(Exception.class, () -> ResponseQuery.inspect(b, "jsonpath", q));
    String many = "[" + "1,".repeat(1000) + "1]";
    assertThrows(Exception.class, () -> ResponseQuery.inspect(many, "jsonpath", "$[::-1]"));
  }

  @Test
  void selectorUnionsPreserveOrderDuplicatesAndEscapedNames() throws Exception {
    String b = "{\"a\":1,\"b\":2,\"x,y\":3,\"x]y\":4,\"rows\":[0,1,2,3]}";
    assertEquals(
      Json.parse("[2,1,2,3,4]"),
      Json.parse(
        ResponseQuery.inspect(b, "jsonpath", "$['b','a','b','x,y','x]y']").path("output").asText()
      )
    );
    assertEquals(
      Json.parse("[3,0,1,0,1,2,3]"),
      Json.parse(ResponseQuery.inspect(b, "jsonpath", "$.rows[-1,0:2,*]").path("output").asText())
    );
  }

  @Test
  void descendantSelectorsPreorderNestedArraysAndUnicode() throws Exception {
    String b =
      "{\"name\":\"root\",\"rows\":[{\"name\":\"one\",\"child\":{\"name\":\"雪\"}},{\"name\":null}]}";
    assertEquals(
      Json.parse("[\"root\",\"one\",\"雪\",null]"),
      Json.parse(ResponseQuery.inspect(b, "jsonpath", "$..name").path("output").asText())
    );
    assertEquals(4, ResponseQuery.inspect(b, "jsonpath", "$..['name']").path("count").asInt());
    assertEquals(0, ResponseQuery.inspect(b, "jsonpath", "$..absent").path("count").asInt());
    assertEquals(
      Json.parse("[[0],0,1,2]"),
      Json.parse(
        ResponseQuery.inspect("[[0],[1,[2]]]", "jsonpath", "$..[0]").path("output").asText()
      )
    );
  }

  @Test
  void malformedUnionDescentAndBoundsRefuseWithoutPartialOutput() {
    for (String q : new String[] {
      "$..",
      "$...x",
      "$.[0]",
      "$['a',]",
      "$[,0]",
      "$[0,,1]",
      "$[?(@.x),0]",
      "$[0,foo()]",
      "$['x]",
    })
      assertThrows(Exception.class, () -> ResponseQuery.inspect("{}", "jsonpath", q), q);
    String many = "[" + "{\"x\":1},".repeat(1000) + "{\"x\":1}]";
    assertThrows(Exception.class, () -> ResponseQuery.inspect(many, "jsonpath", "$..x"));
    String deep = "[".repeat(130) + "0" + "]".repeat(130);
    assertThrows(Exception.class, () -> ResponseQuery.inspect(deep, "jsonpath", "$..missing"));
    assertThrows(Exception.class, () ->
      ResponseQuery.inspect("{}", "jsonpath", "$[" + "0,".repeat(32) + "0]")
    );
  }

  @Test
  void descendantWildcardFiltersAndNoExecution() throws Exception {
    String b = "{\"a\":[{\"x\":1},{\"x\":2}],\"b\":{\"x\":3}}";
    assertEquals(7, ResponseQuery.inspect(b, "jsonpath", "$..*").path("count").asInt());
    assertEquals(2, ResponseQuery.inspect(b, "jsonpath", "$.*").path("count").asInt());
    assertEquals(
      Json.parse("[3,2]"),
      Json.parse(ResponseQuery.inspect(b, "jsonpath", "$..[?(@.x > 1)].x").path("output").asText())
    );
  }
}
