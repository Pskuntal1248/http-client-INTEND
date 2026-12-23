package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class JsonPathRightCandidateTest {

  int count(String body, String q) throws Exception {
    return ResponseQuery.inspect(body, "jsonpath", q).path("count").asInt();
  }

  @Test
  void candidatePathsOrderingQuotesAndTypedEquality() throws Exception {
    String body = "[{\"lo\":1,\"hi\":2},{\"lo\":3,\"hi\":2},{\"lo\":2,\"hi\":2.0}]";
    assertEquals(2, count(body, "$[?(@.lo <= @['hi'])]"));
    assertEquals(1, count(body, "$[?(@.lo == @.hi)]"));
    assertEquals(
      2,
      count(
        "[{\"a\":[1],\"b\":[1.0]},{\"a\":{\"n\":1},\"b\":{\"n\":1.0}},{\"a\":1,\"b\":\"1\"}]",
        "$[?(@.a == @.b)]"
      )
    );
    assertEquals(1, count("[{\"a\":[1,2],\"b\":2}]", "$[?(@.a[-1] == @.b)]"));
  }

  @Test
  void missingNothingAndNullRetainDistinctComparisonSemantics() throws Exception {
    String body = "[{}, {\"a\":null}, {\"a\":null,\"b\":null}]";
    assertEquals(2, count(body, "$[?(@.a == @.b)]"));
    assertEquals(2, count(body, "$[?(@.a <= @.b)]"));
    assertEquals(1, count(body, "$[?(@.a != @.b)]"));
    assertEquals(0, count(body, "$[?(@.a < @.b)]"));
    assertEquals(1, count(body, "$[?(@.a && @.a == @.b)]"));
  }

  @Test
  void nonSingularRootAndFunctionsRefuseAndStructuralComparisonBounded() throws Exception {
    for (String q : new String[] {
      "$[?(@.a == @[*])]",
      "$[?(@.a == @..a)]",
      "$[?(@.a == @['a','b'])]",
      "$[?(@.a == length(@.b))]",
    })
      assertThrows(Exception.class, () -> count("[{}]", q));
    String deep = "1";
    for (int i = 0; i < 34; i++) deep = "[" + deep + "]";
    final String body = "[{\"a\":" + deep + ",\"b\":" + deep + "}]";
    assertThrows(Exception.class, () -> count(body, "$[?(@.a == @.b)]"));
  }

  @Test
  void cumulativeComparisonWorkRefusesWholeQuery() throws Exception {
    String values = "[" + "1,".repeat(99) + "1]",
      row = "{\"a\":" + values + ",\"b\":" + values + "}";
    String body = "[" + (row + ",").repeat(100) + row + "]";
    assertThrows(Exception.class, () -> count(body, "$[?(@.a == @.b)]"));
  }
}
