package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.*;

class OpenApiHeadersTest {

  String spec(String headers) {
    return (
      "{\"openapi\":\"3.1.0\",\"paths\":{\"/pets\":{\"get\":{\"responses\":{\"200\":{\"headers\":" +
      headers +
      "}}}}}}"
    );
  }

  com.fasterxml.jackson.databind.node.ObjectNode run() {
    var r = Json.obj().put("state", "complete").put("id", "fixture").put("status", 200);
    r.set(
      "headers",
      Json.arr().add(Json.pair("x-limit", "42")).add(Json.pair("X-Private", "private-value"))
    );
    return r;
  }

  @Test
  void checksRequiredPrimitiveWithoutReturningValues() throws Exception {
    String spec = spec(
      "{\"X-Limit\":{\"required\":true,\"schema\":{\"type\":\"integer\",\"minimum\":1}},\"X-Private\":{\"schema\":{\"type\":\"string\"}}}"
    );
    var report = OpenApiHeaders.check(spec, "/pets", "get", run());
    assertEquals("passed", report.path("state").asText());
    assertFalse(report.toString().contains("private-value"));
    assertFalse(report.toString().contains("42"));
  }

  @Test
  void missingInvalidAmbiguousAndUnsupportedNeverPass() throws Exception {
    assertEquals(
      "violated",
      OpenApiHeaders.check(
        spec("{\"X-Missing\":{\"required\":true,\"schema\":{\"type\":\"string\"}}}"),
        "/pets",
        "get",
        run()
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "incomplete",
      OpenApiHeaders.check(
        spec("{\"X-Limit\":{\"schema\":{\"type\":\"array\"}}}"),
        "/pets",
        "get",
        run()
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "violated",
      OpenApiHeaders.check(
        spec("{\"X-Private\":{\"schema\":{\"type\":\"integer\"}}}"),
        "/pets",
        "get",
        run()
      )
        .path("state")
        .asText()
    );
    var repeated = run();
    ((com.fasterxml.jackson.databind.node.ArrayNode) repeated.path("headers")).add(
      Json.pair("X-Limit", "43")
    );
    assertEquals(
      "incomplete",
      OpenApiHeaders.check(
        spec("{\"X-Limit\":{\"schema\":{\"type\":\"integer\"}}}"),
        "/pets",
        "get",
        repeated
      )
        .path("state")
        .asText()
    );
  }

  @Test
  void arrayAndObjectSimpleSerialization() throws Exception {
    String[] schemas = {
      "{\"type\":\"array\",\"items\":{\"type\":\"integer\"},\"minItems\":2}",
      "{\"type\":\"object\",\"properties\":{\"a\":{\"type\":\"integer\"},\"b\":{\"type\":\"boolean\"}},\"required\":[\"a\",\"b\"],\"additionalProperties\":false}",
    };
    for (int n = 0; n < 3; n++) {
      var r = run();
      ((ArrayNode) r.path("headers"))
        .removeAll()
        .add(Json.pair("X-Test", n == 0 ? "1, 2" : n == 1 ? "a,1,b,true" : "a=1,b=true"));
      var report = OpenApiHeaders.check(
        spec(
          "{\"X-Test\":{\"explode\":" + (n == 2) + ",\"schema\":" + schemas[n == 0 ? 0 : 1] + "}}"
        ),
        "/pets",
        "get",
        r
      );
      assertEquals("passed", report.path("state").asText(), report.toString());
      assertFalse(report.toString().contains("a=1"));
    }
  }

  @Test
  void arraysObjectsMalformedAndUnsupportedStayHonest() throws Exception {
    String array =
      "{\"X-Test\":{\"schema\":{\"type\":\"array\",\"items\":{\"type\":\"integer\"}}}}";
    for (String[] item : new String[][] {
      { "1,no", "violated" },
      { "\"1,2\"", "incomplete" },
      { "1,2", "passed" },
    }) {
      var r = run();
      ((ArrayNode) r.path("headers")).removeAll().add(Json.pair("X-Test", item[0]));
      assertEquals(
        item[1],
        OpenApiHeaders.check(spec(array), "/pets", "get", r).path("state").asText()
      );
    }
    String object =
      "{\"X-Test\":{\"explode\":true,\"schema\":{\"type\":\"object\",\"properties\":{\"a\":{\"type\":\"integer\"}},\"additionalProperties\":false}}}";
    for (String value : new String[] { "a=1,a=2", "a=1,b=2", "a=oops", "a" }) {
      var r = run();
      ((ArrayNode) r.path("headers")).removeAll().add(Json.pair("X-Test", value));
      assertEquals(
        "violated",
        OpenApiHeaders.check(spec(object), "/pets", "get", r).path("state").asText(),
        value
      );
    }
  }

  @Test
  void structuredHeaderBoundsAndNestedEmptyDoNotPass() throws Exception {
    var r = run();
    ((ArrayNode) r.path("headers")).removeAll().add(Json.pair("X-Test", ""));
    assertEquals(
      "incomplete",
      OpenApiHeaders.check(
        spec("{\"X-Test\":{\"schema\":{\"type\":\"array\",\"items\":{\"type\":\"object\"}}}}"),
        "/pets",
        "get",
        r
      )
        .path("state")
        .asText()
    );
    ((ArrayNode) r.path("headers")).removeAll().add(Json.pair("X-Test", "1,".repeat(1000) + "1"));
    assertEquals(
      "incomplete",
      OpenApiHeaders.check(
        spec("{\"X-Test\":{\"schema\":{\"type\":\"array\",\"items\":{\"type\":\"integer\"}}}}"),
        "/pets",
        "get",
        r
      )
        .path("state")
        .asText()
    );
  }
}
