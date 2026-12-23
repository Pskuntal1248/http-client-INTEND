package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class JsonPathSingularFilterTest {

  final String body =
    "{\"items\":[{\"a]b\":[1,2],\"name\":\"a&&b)\"},{\"a]b\":[4,5],\"name\":\"two\"},{\"name\":null}]}";

  int count(String q) throws Exception {
    return ResponseQuery.inspect(body, "jsonpath", q).path("count").asInt();
  }

  @Test
  void quotedNamesIndicesLiteralsAndLogicalExpressions() throws Exception {
    assertEquals(1, count("$.items[?(@['a]b'][-1] == 2)].name"));
    assertEquals(2, count("$.items[?(@[\"a]b\"][0] >= 1 && @.name != null)]"));
    assertEquals(1, count("$.items[?(@.name == 'a&&b)')]"));
    assertEquals(1, count("$.items[?(@['name'] == 'two' || !@.name)]"));
    assertEquals(2, count("$.items[?(@['a]b'][1])]"));
    assertEquals(
      1,
      ResponseQuery.inspect("[1,2,3]", "jsonpath", "$[?(@ == 2)]").path("count").asInt()
    );
    assertEquals(
      1,
      ResponseQuery.inspect(
        "[{\"n\":9007199254740993},{\"n\":9007199254740992}]",
        "jsonpath",
        "$[?(@.n == 9007199254740993)]"
      )
        .path("count")
        .asInt()
    );
  }

  @Test
  void escapeAndNegativeIndexAndRefusals() throws Exception {
    assertTrue(
      JsonPathFilter.parse("?@['a\\'b'][0] == 'x\\'y'").test(
        SchemaCheck.parse("{\"a'b\":[\"x'y\"]}")
      )
    );
    for (String q : new String[] {
      "$[?(@[*] == 1)]",
      "$[?(@[0,1] == 1)]",
      "$[?(@[0:1] == 1)]",
      "$[?(@..x == 1)]",
      "$[?(@[?@.x] == 1)]",
      "$[?(@[-0] == 1)]",
      "$[?(@[01] == 1)]",
      "$[?(@[9999999] == 1)]",
      "$[?(@['a] == 1)]",
      "$[?length(@.x) > 1]",
    })
      assertThrows(Exception.class, () -> ResponseQuery.inspect(body, "jsonpath", q), q);
  }
}
