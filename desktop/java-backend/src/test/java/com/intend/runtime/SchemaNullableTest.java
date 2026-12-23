package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaNullableTest {

  String state(String schema, String data) throws Exception {
    return SchemaCheck.check(SchemaCheck.parse(schema), SchemaCheck.parse(data))
      .path("state")
      .asText();
  }

  @Test
  void nullableOnlyWidensExplicitTypeNeverSkipsOtherConstraints() throws Exception {
    assertEquals("passed", state("{\"type\":\"string\",\"nullable\":true}", "null"));
    assertEquals(
      "violated",
      state("{\"type\":\"string\",\"nullable\":true,\"enum\":[\"x\"]}", "null")
    );
    assertEquals(
      "passed",
      state("{\"type\":\"string\",\"nullable\":true,\"enum\":[\"x\",null]}", "null")
    );
    assertEquals(
      "violated",
      state("{\"type\":\"string\",\"nullable\":true,\"const\":\"x\"}", "null")
    );
    assertEquals(
      "violated",
      state("{\"type\":\"string\",\"nullable\":true,\"not\":{\"type\":\"null\"}}", "null")
    );
    assertEquals(
      "violated",
      state("{\"nullable\":true,\"allOf\":[{\"type\":\"string\"}]}", "null")
    );
    assertEquals(
      "passed",
      state(
        "{\"type\":\"string\",\"nullable\":true,\"anyOf\":[{\"const\":null},{\"type\":\"string\"}]}",
        "null"
      )
    );
  }

  @Test
  void malformedTypesFlagsAndUnknownKeywordsCannotPass() throws Exception {
    assertEquals("incomplete", state("{\"nullable\":\"true\"}", "null"));
    assertEquals("incomplete", state("{\"nullable\":true,\"type\":42}", "null"));
    assertEquals("incomplete", state("{\"nullable\":true,\"type\":\"bad\"}", "null"));
    assertEquals(
      "incomplete",
      state("{\"nullable\":true,\"type\":\"string\",\"unknown\":true}", "null")
    );
    assertEquals("violated", state("{\"nullable\":false,\"type\":\"string\"}", "null"));
    assertEquals("violated", state("{\"nullable\":true,\"type\":[\"string\"]}", "null"));
    assertEquals("passed", state("{\"nullable\":true,\"type\":\"integer\"}", "2"));
  }

  @Test
  void openApiResponseAndDraftBothRejectEnumNull() throws Exception {
    String schema = "{\"type\":\"string\",\"nullable\":true,\"enum\":[\"x\"]}";
    String spec = new OpenApiDirectionTest().spec("3.0.4", schema);
    var run = new OpenApiContractTest().run("null");
    var result = OpenApiContract.check(spec, "/pets", "post", run);
    assertEquals("violated", result.path("state").asText());
    assertEquals(
      "violated",
      SchemaCheck.check(
        SchemaCheck.parse(result.path("assertionDraft").path("expected").asText()),
        SchemaCheck.parse("null")
      )
        .path("state")
        .asText()
    );
  }
}
