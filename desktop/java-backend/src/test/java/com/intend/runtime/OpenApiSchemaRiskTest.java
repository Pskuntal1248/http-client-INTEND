package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiSchemaRiskTest {

  String spec(String schema) {
    return (
      "{\"openapi\":\"3.1.0\",\"paths\":{\"/x\":{\"post\":{\"requestBody\":{\"content\":{\"application/json\":{\"schema\":" +
      schema +
      "}}},\"responses\":{\"200\":{\"content\":{\"application/json\":{\"schema\":" +
      schema +
      "}}}}}}}}"
    );
  }

  @Test
  void constraintPropertyCompositionAndPrivacy() throws Exception {
    var r = OpenApiRisk.compare(
      spec("{\"type\":\"object\",\"properties\":{\"PRIVATE_NAME\":{\"enum\":[\"PRIVATE_OLD\"]}}}"),
      spec("{\"type\":\"object\",\"properties\":{\"PRIVATE_NAME\":{\"enum\":[\"PRIVATE_NEW\"]}}}")
    );
    String text = r.toString();
    assertTrue(text.contains("request-body-schema-constraint-changed"));
    assertTrue(text.contains("response-body-schema-constraint-changed"));
    assertFalse(text.contains("PRIVATE_"));
    assertEquals("incomplete", r.path("state").asText());
    assertTrue(
      OpenApiRisk.compare(spec("{}"), spec("{\"allOf\":[{}]}"))
        .toString()
        .contains("schema-composition-changed")
    );
    assertTrue(
      OpenApiRisk.compare(spec("{\"properties\":{}}"), spec("{\"properties\":{\"private\":{}}}"))
        .toString()
        .contains("schema-properties-changed")
    );
  }

  @Test
  void annotationsIgnoredAndNoPassClaim() throws Exception {
    var r = OpenApiRisk.compare(
      spec("{\"type\":\"string\",\"description\":\"old\",\"example\":\"old\"}"),
      spec(
        "{\"type\":\"string\",\"description\":\"new\",\"example\":\"new\",\"x-note\":\"private\"}"
      )
    );
    assertEquals(0, r.path("findings").size());
    assertEquals("incomplete", r.path("state").asText());
    assertTrue(
      OpenApiRisk.compare(spec("{\"future\":1}"), spec("{\"future\":2}"))
        .toString()
        .contains("schema-other-keyword-changed-review-incomplete")
    );
  }

  @Test
  void refsResolveButNoPrivateTargetsOrExternalFetch() throws Exception {
    String a = spec("{\"$ref\":\"#/components/schemas/private\"}");
    var root = (com.fasterxml.jackson.databind.node.ObjectNode) Json.parse(a);
    root.set(
      "components",
      Json.obj().set("schemas", Json.obj().set("private", Json.obj().put("type", "integer")))
    );
    var b = root.deepCopy();
    ((com.fasterxml.jackson.databind.node.ObjectNode) b.at("/components/schemas/private")).put(
      "type",
      "string"
    );
    String report = OpenApiRisk.compare(root.toString(), b.toString()).toString();
    assertTrue(report.contains("schema-constraint-changed"));
    assertFalse(report.contains("components/schemas/private"));
    assertThrows(Exception.class, () ->
      OpenApiRisk.compare(spec("{\"$ref\":\"https://example.invalid/schema\"}"), spec("{}"))
    );
  }

  @Test
  void deepBoundFailsNoPartialReport() throws Exception {
    String s = "{}";
    for (int i = 0; i < 35; i++) s = "{\"items\":" + s + "}";
    final String schema = s;
    assertThrows(Exception.class, () -> OpenApiRisk.compare(spec(schema), spec(schema)));
  }
}
