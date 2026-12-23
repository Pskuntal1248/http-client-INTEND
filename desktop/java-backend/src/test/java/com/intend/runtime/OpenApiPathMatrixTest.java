package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiPathMatrixTest {

  @Test
  void arraysBothModesNamesAndDecodedDelimiters() throws Exception {
    var fixture = new OpenApiPathArrayTest();
    for (boolean explode : new boolean[] { false, true }) {
      String spec = fixture
        .spec("integer", explode)
        .replace("\"explode\":", "\"style\":\"matrix\",\"explode\":");
      assertEquals("passed", fixture.state(spec, explode ? ";ids=1;ids=2" : ";ids=1,2"));
      assertEquals("violated", fixture.state(spec, explode ? ";ids=1;ids=1" : ";ids=1,1"));
      assertEquals("violated", fixture.state(spec, ";other=1,2"));
    }
    String strings = fixture
      .spec("string", true)
      .replace("\"explode\":", "\"style\":\"matrix\",\"explode\":");
    assertEquals("passed", fixture.state(strings, ";ids=a%3Bb;ids=%E9%9B%AA"));
  }

  @Test
  void objectsBothModesConstraintsAndDuplicates() throws Exception {
    var fixture = new OpenApiPathObjectTest();
    for (boolean explode : new boolean[] { false, true }) {
      String spec = fixture
        .spec(explode)
        .replace("\"explode\":", "\"style\":\"matrix\",\"explode\":");
      assertEquals(
        "passed",
        fixture.state(spec, explode ? ";n=2;label=a%3Bb%2C%3Dc" : ";id=n,2,label,a%3Bb%2C%3Dc")
      );
      assertEquals("violated", fixture.state(spec, explode ? ";n=0;label=x" : ";id=n,0,label,x"));
    }
    String spec = fixture.spec(true).replace("\"explode\":", "\"style\":\"matrix\",\"explode\":");
    assertEquals("violated", fixture.state(spec, ";n=2;%6e=3;label=x"));
  }

  @Test
  void primitivesMalformedAndUndefinedFormRefusal() throws Exception {
    var fixture = new OpenApiPathTest();
    String spec = fixture.spec.replace(
      "\"required\":true,",
      "\"required\":true,\"style\":\"matrix\","
    );
    for (String raw : new String[] { ";id=2", ";%69d=2" })
      assertEquals(
        "passed",
        OpenApiPath.check(
          spec,
          "/users/{id}",
          "get",
          new RuntimeTest().req("/").put("url", "https://example.com/users/" + raw)
        )
          .path("state")
          .asText()
      );
    for (String raw : new String[] { "id=2", ";id", ";id=2;other=3", ";other=2" })
      assertEquals(
        "violated",
        OpenApiPath.check(
          spec,
          "/users/{id}",
          "get",
          new RuntimeTest().req("/").put("url", "https://example.com/users/" + raw)
        )
          .path("state")
          .asText()
      );
  }
}
