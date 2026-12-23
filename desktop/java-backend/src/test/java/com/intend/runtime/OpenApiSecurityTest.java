package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiSecurityTest {

  String spec =
    "{\"openapi\":\"3.1.0\",\"security\":[{\"key\":[],\"bearer\":[]},{\"oauth\":[\"private-scope\"]},{}],\"components\":{\"securitySchemes\":{\"key\":{\"type\":\"apiKey\",\"in\":\"header\",\"name\":\"X-Key\"},\"bearer\":{\"type\":\"http\",\"scheme\":\"bearer\"},\"oauth\":{\"type\":\"oauth2\"}}},\"paths\":{\"/x\":{\"get\":{}}}}";

  @Test
  void alternativesInheritanceAndNoValuesOrScopeClaims() throws Exception {
    var r = new RuntimeTest().req("/").put("url", "https://example.com/x?private-query");
    ((com.fasterxml.jackson.databind.node.ArrayNode) r.path("headers")).add(
      Json.pair("X-Key", "private-value")
    );
    ((com.fasterxml.jackson.databind.node.ObjectNode) r.path("auth"))
      .put("kind", "bearer")
      .put("secret", "private-secret");
    var report = OpenApiSecurity.check(spec, "/x", "get", r);
    assertEquals("incomplete", Json.text(report, "state"));
    assertEquals(3, report.path("alternatives").size());
    assertEquals("configured-not-verified", report.at("/alternatives/0/schemes/0/state").asText());
    assertEquals("configured-not-verified", report.at("/alternatives/0/schemes/1/state").asText());
    assertEquals("not-detected", report.at("/alternatives/1/schemes/0/state").asText());
    assertTrue(report.at("/alternatives/2/anonymousAllowedBySpec").asBoolean());
    for (String secret : new String[] {
      "private-query",
      "private-value",
      "private-secret",
      "private-scope",
    })
      assertFalse(report.toString().contains(secret));
  }

  @Test
  void operationOverrideAndUnknownSchemes() throws Exception {
    var r = new RuntimeTest().req("/");
    var root = (com.fasterxml.jackson.databind.node.ObjectNode) SchemaCheck.parse(spec);
    ((com.fasterxml.jackson.databind.node.ObjectNode) root.at("/paths/~1x/get")).set(
      "security",
      Json.arr()
    );
    assertEquals(
      "none-or-unspecified",
      OpenApiSecurity.check(root.toString(), "/x", "get", r).path("declaredSecurity").asText()
    );
    ((com.fasterxml.jackson.databind.node.ObjectNode) root.at("/paths/~1x/get")).set(
      "security",
      Json.arr().add(Json.obj().set("missing", Json.arr()))
    );
    assertEquals(
      "unknown",
      OpenApiSecurity.check(root.toString(), "/x", "get", r)
        .at("/alternatives/0/schemes/0/state")
        .asText()
    );
  }
}
