package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiDirectionTest {

  String spec(String version, String schema) {
    return (
      "{\"openapi\":\"" +
      version +
      "\",\"paths\":{\"/pets\":{\"post\":{\"requestBody\":{\"content\":{\"application/json\":{\"schema\":" +
      schema +
      "}}},\"responses\":{\"200\":{\"content\":{\"application/json\":{\"schema\":" +
      schema +
      "}}}}}}}}"
    );
  }

  final String schema =
    "{\"type\":\"object\",\"required\":[\"id\",\"password\",\"name\"],\"properties\":{\"id\":{\"type\":\"integer\",\"readOnly\":true},\"password\":{\"type\":\"string\",\"writeOnly\":true},\"name\":{\"type\":\"string\"}}}";

  @Test
  void requestAndResponseDifferOnlyRequiredAndDraftAgrees() throws Exception {
    String spec = spec("3.0.4", schema);
    var run = new OpenApiContractTest().run("{\"id\":1,\"name\":\"fixture\"}");
    var report = OpenApiContract.check(spec, "/pets", "post", run);
    assertEquals("passed", report.path("state").asText());
    var draft = SchemaCheck.parse(report.path("assertionDraft").path("expected").asText());
    assertEquals(
      "passed",
      SchemaCheck.check(draft, SchemaCheck.parse(run.path("body").asText()))
        .path("state")
        .asText()
    );
    var request = new RuntimeTest().req("/pets");
    request
      .put("protocol", "http")
      .put("method", "POST")
      .put("url", "https://example.test/pets")
      .put("body", "{\"password\":\"private-marker\",\"name\":\"fixture\"}");
    var checked = OpenApiRequest.check(spec, "/pets", "post", request);
    assertEquals("passed", checked.path("state").asText());
    assertFalse(checked.toString().contains("private-marker"));
    run.put("body", "{\"name\":\"fixture\"}");
    assertEquals(
      "violated",
      OpenApiContract.check(spec, "/pets", "post", run).path("state").asText()
    );
    run.put("body", "{\"id\":1,\"name\":\"fixture\",\"password\":3}");
    assertEquals(
      "violated",
      OpenApiContract.check(spec, "/pets", "post", run).path("state").asText()
    );
  }

  @Test
  void localRefsArraysAndGenericAnnotationsRemainNeutral() throws Exception {
    var root = SchemaCheck.parse(
      "{\"openapi\":\"3.0.4\",\"components\":{\"schemas\":{\"Base\":" + schema + "}}}"
    );
    var selected = SchemaCheck.parse(
      "{\"type\":\"array\",\"items\":{\"$ref\":\"#/components/schemas/Base\"}}"
    );
    var projected = OpenApiDirection.project(selected, root, true);
    assertEquals(
      "passed",
      SchemaCheck.check(projected, SchemaCheck.parse("[{\"id\":1,\"name\":\"ok\"}]"), root)
        .path("state")
        .asText()
    );
    root = ((com.fasterxml.jackson.databind.node.ObjectNode) root).put("openapi", "3.1.0");
    assertEquals(selected, OpenApiDirection.project(selected, root, true));
    assertEquals(
      "violated",
      SchemaCheck.check(SchemaCheck.parse(schema), SchemaCheck.parse("{\"id\":1,\"name\":\"ok\"}"))
        .path("state")
        .asText()
    );
  }

  @Test
  void conflictingFlagsCompositionAndReferenceCyclesIncomplete() throws Exception {
    var root = SchemaCheck.parse("{\"openapi\":\"3.0.4\"}");
    for (String text : new String[] {
      "{\"required\":[\"x\"],\"properties\":{\"x\":{\"readOnly\":true,\"writeOnly\":true}}}",
      "{\"required\":[\"x\"],\"properties\":{\"x\":{\"readOnly\":\"yes\"}}}",
      "{\"allOf\":[" + schema + "]}",
    }) {
      var projected = OpenApiDirection.project(SchemaCheck.parse(text), root, true);
      assertEquals(
        "incomplete",
        SchemaCheck.check(projected, SchemaCheck.parse("{\"id\":1,\"name\":\"ok\"}"), root)
          .path("state")
          .asText()
      );
    }
    assertEquals(
      "incomplete",
      SchemaCheck.check(
        OpenApiDirection.project(
          SchemaCheck.parse("{\"$ref\":\"#/x\"}"),
          SchemaCheck.parse("{\"openapi\":\"3.0.4\",\"x\":{\"$ref\":\"#/x\"}}"),
          true
        ),
        Json.obj()
      )
        .path("state")
        .asText()
    );
  }
}
