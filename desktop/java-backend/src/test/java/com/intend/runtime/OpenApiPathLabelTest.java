package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiPathLabelTest {

  @Test
  void labelArraysBothModesAndPrefixRules() throws Exception {
    var fixture = new OpenApiPathArrayTest();
    for (boolean explode : new boolean[] { false, true }) {
      String spec = fixture
        .spec("integer", explode)
        .replace("\"explode\":", "\"style\":\"label\",\"explode\":");
      assertEquals("passed", fixture.state(spec, explode ? ".1.2" : ".1,2"));
      assertEquals("violated", fixture.state(spec, explode ? ".1.1" : ".1,1"));
      assertEquals("violated", fixture.state(spec, "1,2"));
    }
    String strings = fixture
      .spec("string", true)
      .replace("\"explode\":", "\"style\":\"label\",\"explode\":");
    assertEquals("passed", fixture.state(strings, ".a%2Eb.%E9%9B%AA"));
  }

  @Test
  void labelObjectsTypedConstraintsAndEncodedDotsNeverResplit() throws Exception {
    var fixture = new OpenApiPathObjectTest();
    for (boolean explode : new boolean[] { false, true }) {
      String spec = fixture
        .spec(explode)
        .replace("\"explode\":", "\"style\":\"label\",\"explode\":");
      assertEquals(
        "passed",
        fixture.state(spec, explode ? ".n=2.label=a%2Eb" : ".n,2,label,a%2Eb")
      );
      assertEquals("violated", fixture.state(spec, explode ? ".n=0.label=x" : ".n,0,label,x"));
    }
    String spec = fixture.spec(true).replace("\"explode\":", "\"style\":\"label\",\"explode\":");
    assertEquals("violated", fixture.state(spec, ".n=2.label=x.%6e=3"));
  }

  @Test
  void labelPrimitivesAndUnsupportedStylesRemainQualified() throws Exception {
    var fixture = new OpenApiPathTest();
    String spec = fixture.spec.replace(
      "\"required\":true,",
      "\"required\":true,\"style\":\"label\","
    );
    var request = new RuntimeTest().req("/").put("url", "https://example.com/users/.2");
    assertEquals(
      "passed",
      OpenApiPath.check(spec, "/users/{id}", "get", request).path("state").asText()
    );
    assertEquals(
      "incomplete",
      OpenApiPath.check(spec.replace("label", "unsupported"), "/users/{id}", "get", request)
        .path("state")
        .asText()
    );
  }
}
