package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiPathObjectTest {

  String spec(boolean explode) {
    return (
      "{\"openapi\":\"3.1.0\",\"paths\":{\"/users/{id}\":{\"get\":{\"parameters\":[{\"in\":\"path\",\"name\":\"id\",\"required\":true,\"explode\":" +
      explode +
      ",\"schema\":{\"type\":\"object\",\"required\":[\"n\",\"label\"],\"additionalProperties\":false,\"properties\":{\"n\":{\"type\":\"integer\",\"minimum\":1},\"label\":{\"type\":\"string\"}}}}]}}}}"
    );
  }

  String state(String spec, String raw) throws Exception {
    return OpenApiPath.check(
      spec,
      "/users/{id}",
      "get",
      new RuntimeTest().req("/").put("url", "https://example.com/users/" + raw)
    )
      .path("state")
      .asText();
  }

  @Test
  void bothExplodeModesTypedFieldsAndSchemaChecks() throws Exception {
    assertEquals("passed", state(spec(false), "n,2,label,%E9%9B%AA%2C%3Dx"));
    assertEquals("passed", state(spec(true), "n=2,label=%E9%9B%AA%2C%3Dx"));
    assertEquals("violated", state(spec(false), "n,0,label,x"));
    assertEquals("violated", state(spec(true), "n=2"));
    assertEquals("violated", state(spec(true), "n=2,label=x,extra=y"));
    assertEquals("violated", state(spec(true), "n=PRIVATE,label=x"));
  }

  @Test
  void duplicateDecodedKeysMalformedAndUnsupportedValuesNeverPass() throws Exception {
    for (String raw : new String[] { "n=2,%6e=3,label=x", "n=2,label", "n,2,label,x" })
      assertEquals("violated", state(spec(true), raw));
    assertEquals("violated", state(spec(false), "n,2,label"));
    assertEquals(
      "incomplete",
      state(spec(true).replace("\"integer\"", "\"array\""), "n=2,label=x")
    );
    assertEquals("incomplete", state(spec(true), "n=2," + "label=x,".repeat(199) + "z=x"));
  }

  @Test
  void noTrimmingEncodedDelimitersAndValuePrivacy() throws Exception {
    var r = OpenApiPath.check(
      spec(true),
      "/users/{id}",
      "get",
      new RuntimeTest()
        .req("/")
        .put("url", "https://example.com/users/n=2,label=PRIVATE%2C%3DVALUE")
    );
    assertEquals("passed", r.path("state").asText());
    assertFalse(r.toString().contains("PRIVATE"));
    assertEquals("violated", state(spec(true), "n=%202,label=x"));
  }
}
