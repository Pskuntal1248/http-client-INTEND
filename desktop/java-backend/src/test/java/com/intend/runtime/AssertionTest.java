package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class AssertionTest {

  static com.fasterxml.jackson.databind.node.ObjectNode assertion(
    String target,
    String operator,
    String expected
  ) {
    return Json.obj().put("target", target).put("operator", operator).put("expected", expected);
  }

  @Test
  void numericAssertionsAreExactFiniteAndMissingNeverPasses() {
    var a = Json.arr();
    a.add(assertion("/value", "lessThan", "9007199254740993"));
    a.add(assertion("/value", "lessThan", "Infinity"));
    a.add(assertion("/missing", "lessThan", "2"));
    a.add(assertion("/value", "lessThan", "NaN"));
    a.add(assertion("status", "lessThan", "300"));
    var results = Engine.evaluate(a, 200, "{\"value\":9007199254740992}", 5);
    assertTrue(results.get(0).path("passed").asBoolean());
    for (int n = 1; n <= 3; n++) assertFalse(results.get(n).path("passed").asBoolean());
    assertTrue(results.get(4).path("passed").asBoolean());
  }

  @Test
  void manyPointersReuseOneResponseTreeAndKeepInputUnchanged() {
    var assertions = Json.arr();
    for (int n = 0; n < 1000; n++) assertions.add(assertion("/nested/id", "equals", "ok"));
    String body = "{\"nested\":{\"id\":\"ok\"},\"padding\":\"" + "a".repeat(1_000_000) + "\"}";
    long started = System.nanoTime();
    var result = Engine.evaluate(assertions, 200, body, 5);
    assertEquals(1000, result.size());
    for (var row : result) assertTrue(row.path("passed").asBoolean());
    assertFalse(assertions.get(0).has("passed"));
    System.out.println(
      "1000 pointer assertions over 1MB JSON ms=" + (System.nanoTime() - started) / 1_000_000
    );
  }

  @Test
  void malformedPointersAndJsonFailClosedWithoutBreakingOtherAssertions() {
    var a = Json.arr();
    a.add(assertion("not-a-pointer", "equals", ""));
    a.add(assertion("/x", "exists", ""));
    a.add(assertion("status", "equals", "200"));
    a.add(assertion("time", "lessThan", "100"));
    var result = Engine.evaluate(a, 200, "not json", 3);
    assertFalse(result.get(0).path("passed").asBoolean());
    assertFalse(result.get(1).path("passed").asBoolean());
    assertTrue(result.get(2).path("passed").asBoolean());
    assertTrue(result.get(3).path("passed").asBoolean());
  }

  @Test
  void responseHeaderTargetsAreCaseInsensitiveAndUseFirstValue() {
    var headers = Json.arr()
      .add(Json.pair("content-type", "application/json; charset=utf-8"))
      .add(Json.pair("x-count", "7"))
      .add(Json.pair("set-cookie", "first=1"))
      .add(Json.pair("set-cookie", "second=2"));
    var a = Json.arr()
      .add(assertion("header:Content-Type", "contains", "application/json"))
      .add(assertion("header:X-COUNT", "lessThan", "10"))
      .add(assertion("header:missing", "equals", ""))
      .add(assertion("header:Set-Cookie", "equals", "first=1"))
      .add(assertion("header:bad name", "exists", ""));
    var result = Engine.evaluate(a, 200, "not json", 1, headers);
    for (int n : new int[] { 0, 1, 3 }) assertTrue(result.get(n).path("passed").asBoolean());
    for (int n : new int[] { 2, 4 }) assertFalse(result.get(n).path("passed").asBoolean());
    assertFalse(result.toString().contains("second=2"));
  }
}
