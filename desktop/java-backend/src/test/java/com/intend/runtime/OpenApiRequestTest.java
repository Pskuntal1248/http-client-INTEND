package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiRequestTest {

  final String spec =
    "{\"openapi\":\"3.1.0\",\"paths\":{\"/pets\":{\"post\":{\"parameters\":[{\"name\":\"limit\",\"in\":\"query\",\"required\":true,\"schema\":{\"type\":\"integer\",\"minimum\":1}}],\"requestBody\":{\"required\":true,\"content\":{\"application/json\":{\"schema\":{\"type\":\"object\",\"required\":[\"name\"]}}}}}}}}";

  @Test
  void rawBodyAndPrimitiveNoValuesOrNetwork() throws Exception {
    var r = new RuntimeTest()
      .req("/pets")
      .put("method", "POST")
      .put("body", "{\"name\":\"PRIVATE_FIXTURE\"}");
    ((com.fasterxml.jackson.databind.node.ArrayNode) r.path("params")).add(Json.pair("limit", "2"));
    var result = OpenApiRequest.check(spec, "/pets", "post", r);
    assertEquals("passed", result.path("state").asText());
    assertFalse(result.toString().contains("PRIVATE_FIXTURE"));
    r.put("body", "{}");
    assertEquals("violated", OpenApiRequest.check(spec, "/pets", "post", r).path("state").asText());
    r.put("body", "{{BODY}}");
    assertEquals(
      "incomplete",
      OpenApiRequest.check(spec, "/pets", "post", r).path("state").asText()
    );
    r.put("method", "GET");
    assertThrows(Exception.class, () -> OpenApiRequest.check(spec, "/pets", "post", r));
  }

  @Test
  void unsupportedAndRawQueriesNeverPass() throws Exception {
    var r = new RuntimeTest().req("/pets").put("method", "POST").put("body", "{\"name\":\"x\"}");
    ((com.fasterxml.jackson.databind.node.ArrayNode) r.path("params")).add(
      Json.pair("limit", "2").put("secret", true)
    );
    assertEquals(
      "incomplete",
      OpenApiRequest.check(spec, "/pets", "post", r).path("state").asText()
    );
    r.put("url", "http://localhost/pets?limit=2");
    assertEquals(
      "incomplete",
      OpenApiRequest.check(spec, "/pets", "post", r).path("state").asText()
    );
    r.put("url", "http://localhost/pets");
    ((com.fasterxml.jackson.databind.node.ArrayNode) r.path("params")).removeAll();
    ((com.fasterxml.jackson.databind.node.ArrayNode) r.path("params")).add(
      Json.pair("limit", "PRIVATE_BAD")
    );
    var bad = OpenApiRequest.check(spec, "/pets", "post", r);
    assertEquals("violated", bad.path("state").asText());
    assertFalse(bad.toString().contains("PRIVATE_BAD"));
    assertEquals(
      "incomplete",
      OpenApiRequest.check(spec.replace("\"in\":\"query\"", "\"in\":\"path\""), "/pets", "post", r)
        .path("state")
        .asText()
    );
  }
}
