package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class JsonPathSymmetricTest {

  int count(String body, String q) throws Exception {
    return ResponseQuery.inspect(body, "jsonpath", q).path("count").asInt();
  }

  @Test
  void literalAndRootLeftOrderingAndExistence() throws Exception {
    String body = "{\"limit\":2,\"nil\":null,\"rows\":[{\"n\":1},{\"n\":2},{\"n\":3}]}";
    assertEquals(2, count(body, "$.rows[?(2 >= @.n)]"));
    assertEquals(2, count(body, "$.rows[?($.limit >= @.n)]"));
    assertEquals(3, count(body, "$.rows[?($.nil)]"));
    assertEquals(0, count(body, "$.rows[?($.absent)]"));
    assertEquals(3, count(body, "$.rows[?(1 < 2 && null == null && true != false)]"));
  }

  @Test
  void quoteAwareOperatorsLogicalAndMissingSemantics() throws Exception {
    String body = "[{\"a<=>\":\"x>y\"},{}]";
    assertEquals(1, count(body, "$[?('x>y' == @['a<=>'])]"));
    assertEquals(2, count(body, "$[?(!($.missing) && $.missing == @.missing)]"));
    assertEquals(1, count(body, "$[?(null != @['a<=>'] && @['a<=>'])]"));
  }

  @Test
  void invalidLiteralAndNonsingularLeftRefuse() throws Exception {
    for (String q : new String[] {
      "$[?(2)]",
      "$[?(true)]",
      "$[?([] == @)]",
      "$[?({} == @)]",
      "$[?($[*] == @)]",
      "$[?($.a[0:1] == @)]",
      "$[?(1 < 2 < 3)]",
      "$[?(1 === 1)]",
    })
      assertThrows(Exception.class, () -> count("[{}]", q));
  }
}
