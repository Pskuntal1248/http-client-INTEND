package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiDiffTest {

  @Test
  void operationsAndValuesOmittedWithEscapedPointers() throws Exception {
    String a =
        "{\"openapi\":\"3.1.0\",\"paths\":{\"/old\":{\"get\":{\"summary\":\"PRIVATE_OLD\"}}}}",
      b = "{\"openapi\":\"3.1.0\",\"paths\":{\"/new\":{\"post\":{\"summary\":\"PRIVATE_NEW\"}}}}";
    var r = OpenApiDiff.compare(a, b);
    assertEquals("GET /old", r.at("/removedOperations/0").asText());
    assertEquals("POST /new", r.at("/addedOperations/0").asText());
    assertFalse(r.toString().contains("PRIVATE_"));
    assertTrue(r.toString().contains("~1old"));
    assertEquals(0, OpenApiDiff.compare(a, a).path("changes").size());
  }

  @Test
  void refusesTooManyChangesNoTruncatedSuccess() throws Exception {
    var a = Json.obj().put("openapi", "3.1.0");
    a.set("paths", Json.obj());
    var b = a.deepCopy();
    var fields = Json.obj();
    for (int i = 0; i < 501; i++) fields.put("field" + i, i);
    a.set("x", fields);
    b.set("x", Json.obj());
    assertThrows(Exception.class, () -> OpenApiDiff.compare(a.toString(), b.toString()));
  }
}
