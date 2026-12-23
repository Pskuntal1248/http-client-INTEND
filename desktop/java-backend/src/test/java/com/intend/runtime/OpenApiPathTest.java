package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiPathTest {

  String spec =
    "{\"openapi\":\"3.1.0\",\"paths\":{\"/users/{id}\":{\"get\":{\"parameters\":[{\"in\":\"path\",\"name\":\"id\",\"required\":true,\"schema\":{\"type\":\"integer\",\"minimum\":1}}]}}}}";

  @Test
  void exactLiteralPrimitiveAndPrivacy() throws Exception {
    var r = new RuntimeTest()
      .req("/")
      .put("url", "https://example.com/users/9007199254740993?q=UNIQUE_QUERY_SECRET");
    var report = OpenApiPath.check(spec, "/users/{id}", "get", r);
    assertEquals("passed", Json.text(report, "state"));
    assertFalse(report.toString().contains("9007199254740993"));
    assertFalse(report.toString().contains("UNIQUE_QUERY_SECRET"));
    for (String path : new String[] { "/users/0", "/other/1", "/base/users/1", "/users/" }) {
      r.put("url", "https://example.com" + path);
      assertEquals(
        "violated",
        Json.text(OpenApiPath.check(spec, "/users/{id}", "get", r), "state")
      );
    }
    for (String path : new String[] { "/users/%2F", "/users/%ff", "/users/%2E", "/users/{{ID}}" }) {
      r.put("url", "https://example.com" + path);
      assertEquals(
        "incomplete",
        Json.text(OpenApiPath.check(spec, "/users/{id}", "get", r), "state")
      );
    }
  }

  @Test
  void plusAndUnicodeAreDataNotSpace() {
    assertEquals("a+b", OpenApiPath.segment("a+b"));
    assertEquals("雪", OpenApiPath.segment("%E9%9B%AA"));
    assertThrows(Exception.class, () -> OpenApiPath.segment("%5C"));
  }
}
