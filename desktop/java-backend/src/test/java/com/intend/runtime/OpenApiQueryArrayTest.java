package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiQueryArrayTest {

  String spec(String fields) {
    return (
      "{\"openapi\":\"3.1.0\",\"paths\":{\"/pets\":{\"get\":{\"parameters\":[{\"name\":\"ids\",\"in\":\"query\",\"required\":true," +
      fields +
      "\"schema\":{\"type\":\"array\",\"minItems\":2,\"items\":{\"type\":\"integer\",\"minimum\":1}}}]}}}}"
    );
  }

  @Test
  void repeatedRowsDefaultsExplicitExplodeDisabledAndValuePrivacy() throws Exception {
    var r = new RuntimeTest().req("/pets");
    var rows = (com.fasterxml.jackson.databind.node.ArrayNode) r.path("params");
    rows
      .add(Json.pair("ids", "1"))
      .add(Json.pair("ids", "2"))
      .add(Json.pair("ids", "PRIVATE").put("enabled", false));
    assertEquals(
      "passed",
      OpenApiRequest.check(spec(""), "/pets", "get", r).path("state").asText()
    );
    assertEquals(
      "passed",
      OpenApiRequest.check(spec("\"style\":\"form\",\"explode\":true,"), "/pets", "get", r)
        .path("state")
        .asText()
    );
    rows.remove(1);
    assertEquals(
      "violated",
      OpenApiRequest.check(spec(""), "/pets", "get", r).path("state").asText()
    );
    rows.add(Json.pair("ids", "PRIVATE_BAD"));
    var report = OpenApiRequest.check(spec(""), "/pets", "get", r);
    assertEquals("violated", report.path("state").asText());
    assertFalse(report.toString().contains("PRIVATE"));
  }

  @Test
  void uncertainInputsNeverPass() throws Exception {
    var r = new RuntimeTest().req("/pets");
    var rows = (com.fasterxml.jackson.databind.node.ArrayNode) r.path("params");
    rows.add(Json.pair("ids", "1")).add(Json.pair("ids", "2"));
    for (String extra : new String[] {
      "\"explode\":false,",
      "\"explode\":\"true\",",
      "\"allowReserved\":true,",
      "\"style\":\"spaceDelimited\",",
    })
      assertEquals(
        "incomplete",
        OpenApiRequest.check(spec(extra), "/pets", "get", r).path("state").asText()
      );
    ((com.fasterxml.jackson.databind.node.ObjectNode) rows.get(0)).put("secret", true);
    assertEquals(
      "incomplete",
      OpenApiRequest.check(spec(""), "/pets", "get", r).path("state").asText()
    );
    ((com.fasterxml.jackson.databind.node.ObjectNode) rows.get(0))
      .put("secret", false)
      .put("value", "{{ID}}");
    assertEquals(
      "incomplete",
      OpenApiRequest.check(spec(""), "/pets", "get", r).path("state").asText()
    );
  }
}
