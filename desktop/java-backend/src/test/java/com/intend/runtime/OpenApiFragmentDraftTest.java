package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiFragmentDraftTest {

  @Test
  void percentEncodedSchemaReferenceDraftAgreesWithDirectCheck() throws Exception {
    String spec =
      "{\"openapi\":\"3.1.0\",\"paths\":{\"/pets\":{\"get\":{\"responses\":{\"200\":{\"content\":{\"application/json\":{\"schema\":{\"$ref\":\"#%2Fcomponents%2Fschemas%2Fspace%20%2520%20é\"}}}}}}}},\"components\":{\"schemas\":{\"space %20 é\":{\"type\":\"object\",\"required\":[\"id\"]}}}}";
    var r = new OpenApiContractTest().run("{\"id\":1}");
    var report = OpenApiContract.check(spec, "/pets", "get", r);
    assertEquals("passed", report.path("state").asText());
    var draft = SchemaCheck.parse(report.at("/assertionDraft/expected").asText());
    assertEquals(
      "passed",
      SchemaCheck.check(draft, SchemaCheck.parse("{\"id\":1}")).path("state").asText()
    );
    assertEquals(
      "violated",
      SchemaCheck.check(draft, SchemaCheck.parse("{}")).path("state").asText()
    );
  }

  @Test
  void literalPercentAndRemoteInvalidReferencesNotDoubleDecoded() throws Exception {
    var n = SchemaCheck.parse("{\"$ref\":\"#/$defs/%2520\"}");
    var rewritten = OpenApiContract.rewrite(n);
    assertTrue(rewritten.path("$ref").asText().contains("%2520"));
    assertEquals(
      "https://example.test/x",
      OpenApiContract.rewrite(SchemaCheck.parse("{\"$ref\":\"https://example.test/x\"}"))
        .path("$ref")
        .asText()
    );
    assertEquals(
      "#/bad%",
      OpenApiContract.rewrite(SchemaCheck.parse("{\"$ref\":\"#/bad%\"}")).path("$ref").asText()
    );
  }
}
