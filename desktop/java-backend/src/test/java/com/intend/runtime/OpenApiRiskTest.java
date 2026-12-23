package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiRiskTest {

  @Test
  void conservativeRequiredRemovedMediaSecurityAndPrivacy() throws Exception {
    String a =
      "{\"openapi\":\"3.1.0\",\"paths\":{\"/x\":{\"get\":{\"responses\":{\"200\":{\"content\":{\"application/json\":{}}},\"404\":{}}},\"post\":{}}}}";
    var b = OpenApiContract.spec(a).deepCopy();
    var get = (com.fasterxml.jackson.databind.node.ObjectNode) b.at("/paths/~1x/get");
    get.set(
      "parameters",
      Json.arr().add(
        Json.obj().put("name", "PRIVATE_PARAMETER").put("in", "query").put("required", true)
      )
    );
    get.set("requestBody", Json.obj().put("required", true));
    get.set("responses", Json.obj().set("200", Json.obj()));
    get.set("security", Json.arr());
    ((com.fasterxml.jackson.databind.node.ObjectNode) b.at("/paths/~1x")).remove("post");
    var r = OpenApiRisk.compare(a, b.toString());
    String text = r.toString();
    assertTrue(text.contains("operation-removed"));
    assertTrue(text.contains("required-parameter-added-or-tightened"));
    assertTrue(text.contains("request-body-now-required"));
    assertTrue(text.contains("response-status-definition-removed"));
    assertTrue(text.contains("response-media-removed"));
    assertTrue(text.contains("security-definition-changed"));
    assertFalse(text.contains("PRIVATE_PARAMETER"));
    assertEquals("incomplete", Json.text(r, "state"));
    assertEquals(0, OpenApiRisk.compare(a, a).path("findings").size());
  }

  @Test
  void inheritedRequiredOverrideAndReferences() throws Exception {
    String a =
      "{\"openapi\":\"3.0.3\",\"paths\":{\"/x\":{\"parameters\":[{\"in\":\"query\",\"name\":\"x\",\"required\":true}],\"get\":{\"parameters\":[{\"in\":\"query\",\"name\":\"x\",\"required\":false}]}}}}";
    var b = OpenApiContract.spec(a).deepCopy();
    ((com.fasterxml.jackson.databind.node.ObjectNode) b.at("/paths/~1x/get/parameters/0")).put(
      "required",
      true
    );
    assertEquals(1, OpenApiRisk.compare(a, b.toString()).path("findings").size());
    assertThrows(Exception.class, () ->
      OpenApiRisk.compare(
        a,
        "{\"openapi\":\"3.1.0\",\"paths\":{\"/x\":{\"$ref\":\"https://invalid\"}}}"
      )
    );
  }
}
