package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaDuplicateJsonTest {

  @Test
  void exactParserRejectsDuplicateKeysAtAnyDepth() throws Exception {
    for (String s : new String[] {
      "{\"type\":\"string\",\"type\":\"integer\"}",
      "{\"x\":[{\"n\":1,\"n\":2}]}",
      "{\"a\":1,\"\\u0061\":2}",
    })
      assertThrows(Exception.class, () -> SchemaCheck.parse(s));
    assertDoesNotThrow(() -> SchemaCheck.parse("{\"x\":{\"n\":1},\"y\":{\"n\":2}}"));
  }

  @Test
  void wiredSchemaAndBodyDuplicatesNeverPass() throws Exception {
    var a = Json.arr().add(
      Json.obj()
        .put("target", "body")
        .put("operator", "schema")
        .put("expected", "{\"type\":\"object\"}")
    );
    assertFalse(
      Engine.evaluate(a, 200, "{\"id\":1,\"id\":2}", 1).get(0).path("passed").asBoolean()
    );
    ((com.fasterxml.jackson.databind.node.ObjectNode) a.get(0)).put(
      "expected",
      "{\"type\":\"string\",\"type\":\"object\"}"
    );
    assertFalse(Engine.evaluate(a, 200, "{}", 1).get(0).path("passed").asBoolean());
  }

  @Test
  void openApiDuplicateDocumentIsRejectedBeforeSelection() throws Exception {
    assertThrows(Exception.class, () ->
      OpenApiContract.spec("{\"openapi\":\"3.1.0\",\"paths\":{},\"paths\":{}}")
    );
    assertDoesNotThrow(() -> OpenApiContract.spec("{\"openapi\":\"3.1.0\",\"paths\":{}}"));
  }
}
