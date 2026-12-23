package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class JsonPathRootRightTest {

  int count(String body, String q) throws Exception {
    return ResponseQuery.inspect(body, "jsonpath", q).path("count").asInt();
  }

  @Test
  void rootSingularPathsUseOriginalResponseNotCurrentArrayOrCandidate() throws Exception {
    String body =
      "{\"limit\":2,\"rows\":[{\"x\":1,\"limit\":0},{\"x\":2},{\"x\":3}],\"limits\":[0,2]}";
    assertEquals(2, count(body, "$.rows[?(@.x <= $.limit)]"));
    assertEquals(2, count(body, "$.rows[?(@.x <= $['limits'][-1])]"));
    assertEquals(1, count(body, "$.rows[?(@.x == $.limit && @.x > 0)]"));
    assertEquals(3, count(body, "$.rows[?(@.missing == $.absent)]"));
  }

  @Test
  void rootContainerEqualityNullMissingAndRefusals() throws Exception {
    String body =
      "{\"expected\":{\"n\":1.0},\"rows\":[{\"a\":{\"n\":1}},{\"a\":null},{}],\"nil\":null}";
    assertEquals(1, count(body, "$.rows[?(@.a == $.expected)]"));
    assertEquals(1, count(body, "$.rows[?(@.a == $.nil)]"));
    assertEquals(1, count(body, "$.rows[?(@.a == $.missing)]"));
    for (String q : new String[] {
      "$.rows[?(@.a == $..expected)]",
      "$.rows[?(@.a == $[*])]",
      "$.rows[?(@.a == $['a','b'])]",
      "$.rows[?(@.a == $.rows[0:1])]",
    })
      assertThrows(Exception.class, () -> count(body, q));
  }
}
