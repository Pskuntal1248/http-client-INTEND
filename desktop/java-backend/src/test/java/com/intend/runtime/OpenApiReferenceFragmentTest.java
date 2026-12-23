package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiReferenceFragmentTest {

  @Test
  void responseObjectEncodedNameAndChainResolve() throws Exception {
    String spec =
      "{\"openapi\":\"3.1.2\",\"paths\":{\"/pets\":{\"get\":{\"responses\":{\"200\":{\"$ref\":\"#%2Fcomponents%2Fresponses%2Fspace%20%2520%20é\"}}}}},\"components\":{\"responses\":{\"space %20 é\":{\"$ref\":\"#/components/responses/a+b\"},\"a+b\":{\"content\":{\"application/json\":{\"schema\":{\"type\":\"object\",\"required\":[\"id\"]}}}}}}}";
    assertEquals(
      "passed",
      OpenApiContract.check(spec, "/pets", "get", new OpenApiContractTest().run("{\"id\":1}"))
        .path("state")
        .asText()
    );
    assertEquals(
      "violated",
      OpenApiContract.check(spec, "/pets", "get", new OpenApiContractTest().run("{}"))
        .path("state")
        .asText()
    );
  }

  @Test
  void canonicalArrayKeysEscapesAndCycleGuard() throws Exception {
    var root = SchemaCheck.parse(
      "{\"x\":[{\"type\":\"object\"}],\"01\":true,\"a/b\":false,\"cycle\":{\"$ref\":\"#%2Fcycle\"}}"
    );
    assertTrue(OpenApiContract.ref(root, SchemaCheck.parse("{\"$ref\":\"#/01\"}")).asBoolean());
    assertFalse(
      OpenApiContract.ref(root, SchemaCheck.parse("{\"$ref\":\"#/a%7E1b\"}")).asBoolean()
    );
    assertEquals(
      "object",
      OpenApiContract.ref(root, SchemaCheck.parse("{\"$ref\":\"#/x/0\"}")).path("type").asText()
    );
    for (String key : new String[] { "01", "-", "1", "9999999999999" })
      assertThrows(Exception.class, () ->
        OpenApiContract.ref(root, SchemaCheck.parse("{\"$ref\":\"#/x/" + key + "\"}"))
      );
    for (String ref : new String[] {
      "#/cycle",
      "#/bad%",
      "#/x/%C0%AF",
      "https://example.test/schema",
      "#anchor",
    })
      assertThrows(Exception.class, () ->
        OpenApiContract.ref(root, SchemaCheck.parse("{\"$ref\":\"" + ref + "\"}"))
      );
  }
}
