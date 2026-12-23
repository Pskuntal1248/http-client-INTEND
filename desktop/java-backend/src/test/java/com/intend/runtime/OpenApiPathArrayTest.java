package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiPathArrayTest {

  String spec(String type, boolean explode) {
    return (
      "{\"openapi\":\"3.1.0\",\"paths\":{\"/users/{ids}\":{\"get\":{\"parameters\":[{\"in\":\"path\",\"name\":\"ids\",\"required\":true,\"explode\":" +
      explode +
      ",\"schema\":{\"type\":\"array\",\"minItems\":2,\"uniqueItems\":true,\"items\":{\"type\":\"" +
      type +
      "\"}}}]}}}}"
    );
  }

  String state(String spec, String raw) throws Exception {
    return OpenApiPath.check(
      spec,
      "/users/{ids}",
      "get",
      new RuntimeTest().req("/").put("url", "https://example.com/users/" + raw)
    )
      .path("state")
      .asText();
  }

  @Test
  void simpleArraysBothExplodeModesWithWholeArrayConstraints() throws Exception {
    for (boolean explode : new boolean[] { false, true }) {
      assertEquals("passed", state(spec("integer", explode), "1,2"));
      assertEquals("violated", state(spec("integer", explode), "1,1"));
      assertEquals("violated", state(spec("integer", explode), "1"));
      assertEquals("violated", state(spec("integer", explode), "1,no"));
      assertEquals("passed", state(spec("boolean", explode), "true,false"));
    }
    assertEquals("passed", state(spec("string", false), "a%2Cb,%E9%9B%AA"));
  }

  @Test
  void encodedDelimitersNeverResplitAndPrivacyUnsupportedRemainQualified() throws Exception {
    assertEquals("violated", state(spec("integer", false), "1%2C2,3"));
    assertEquals("incomplete", state(spec("object", false), "a,b"));
    var r = OpenApiPath.check(
      spec("string", false),
      "/users/{ids}",
      "get",
      new RuntimeTest().req("/").put("url", "https://example.com/users/PRIVATE_ONE,PRIVATE_TWO")
    );
    assertFalse(r.toString().contains("PRIVATE_"));
    assertEquals("incomplete", state(spec("string", false), "a,%2F"));
    assertEquals("incomplete", state(spec("string", false), "a,".repeat(200) + "z"));
  }
}
