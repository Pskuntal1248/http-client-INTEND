package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class OpenApiContractTest {

  final String spec =
    "{\"openapi\":\"3.1.0\",\"paths\":{\"/pets\":{\"get\":{\"responses\":{\"2XX\":{\"content\":{\"application/json\":{\"schema\":{\"$ref\":\"#/components/schemas/Pet\"}}}}}}}},\"components\":{\"schemas\":{\"Pet\":{\"type\":\"object\",\"required\":[\"id\"]}}}}";

  com.fasterxml.jackson.databind.node.ObjectNode run(String body) {
    var r = Json.obj().put("id", "r").put("state", "complete").put("status", 200).put("body", body);
    r.set("headers", Json.arr().add(Json.pair("Content-Type", "application/json; charset=utf-8")));
    return r;
  }

  @Test
  void selectsRangeMediaLocalSchemaAndReportsNoRawBody() throws Exception {
    assertEquals(1, OpenApiContract.operations(spec).path("operations").size());
    assertEquals(
      "passed",
      OpenApiContract.check(spec, "/pets", "get", run("{\"id\":1}")).path("state").asText()
    );
    var fail = OpenApiContract.check(spec, "/pets", "get", run("{\"secret\":\"private\"}"));
    assertEquals("violated", fail.path("state").asText());
    assertFalse(fail.toString().contains("private"));
  }

  @Test
  void rejectsMissingOperationAndUnfinishedRun() throws Exception {
    assertThrows(Exception.class, () -> OpenApiContract.check(spec, "/missing", "get", run("{}")));
    var r = run("{}");
    r.put("state", "running");
    assertThrows(Exception.class, () -> OpenApiContract.check(spec, "/pets", "get", r));
  }

  @Test
  void bundledDraftWorksOfflineAndPersistsNoResponse() throws Exception {
    var report = OpenApiContract.check(spec, "/pets", "get", run("{}"));
    var draft = report.path("assertionDraft");
    assertEquals("schema", draft.path("operator").asText());
    var schema = SchemaCheck.parse(draft.path("expected").asText());
    assertEquals(
      "passed",
      SchemaCheck.check(schema, SchemaCheck.parse("{\"id\":2}")).path("state").asText()
    );
    assertEquals(
      "violated",
      SchemaCheck.check(schema, SchemaCheck.parse("{}")).path("state").asText()
    );
  }

  String mediaSpec(String content) {
    return (
      "{\"openapi\":\"3.1.0\",\"paths\":{\"/pets\":{\"get\":{\"responses\":{\"200\":{\"content\":" +
      content +
      "}}}}}}"
    );
  }

  @Test
  void mostSpecificWinsRegardlessOfEarlierLowerTie() throws Exception {
    String fail = "{\"schema\":false}",
      pass = "{\"schema\":{\"type\":\"object\"}}";
    String content =
      "{\"APPLICATION/*\":" +
      fail +
      ",\"application/*\":" +
      fail +
      ",\"application/json\":" +
      pass +
      "}";
    var result = OpenApiContract.check(mediaSpec(content), "/pets", "get", run("{}"));
    assertEquals("passed", result.path("state").asText());
    assertEquals("application/json", result.path("selectedMedia").asText());
    content =
      "{\"application/json\":" +
      pass +
      ",\"APPLICATION/*\":" +
      fail +
      ",\"application/*\":" +
      fail +
      "}";
    assertEquals(
      "passed",
      OpenApiContract.check(mediaSpec(content), "/pets", "get", run("{}")).path("state").asText()
    );
    assertEquals(
      "incomplete",
      OpenApiContract.check(
        mediaSpec("{\"application/json\":" + pass + ",\"APPLICATION/JSON\":" + fail + "}"),
        "/pets",
        "get",
        run("{}")
      )
        .path("state")
        .asText()
    );
  }

  @Test
  void wildcardAndResponseHeaderUncertaintyDoNotGuess() throws Exception {
    String text = mediaSpec("{\"*/*\":{\"schema\":false},\"application/*\":{\"schema\":true}}");
    assertEquals(
      "passed",
      OpenApiContract.check(text, "/pets", "get", run("{}")).path("state").asText()
    );
    var r = run("{}");
    r.set("headers", Json.arr());
    assertEquals(
      "incomplete",
      OpenApiContract.check(text, "/pets", "get", r).path("state").asText()
    );
    for (String value : new String[] {
      "text/plain",
      "application/json, text/plain",
      "*/*",
      "",
      "bad",
    }) {
      r = run("{}");
      ((com.fasterxml.jackson.databind.node.ArrayNode) r.path("headers")).add(
        Json.pair("content-type", value)
      );
      var result = OpenApiContract.check(text, "/pets", "get", r);
      assertEquals("incomplete", result.path("state").asText(), value);
      assertFalse(result.has("assertionDraft"));
    }
    r = run("{}");
    ((com.fasterxml.jackson.databind.node.ArrayNode) r.path("headers")).add(
      Json.pair("content-type", "Application/JSON; charset=utf-8")
    );
    assertEquals("passed", OpenApiContract.check(text, "/pets", "get", r).path("state").asText());
    assertEquals(
      "incomplete",
      OpenApiContract.check(
        mediaSpec("{\"application/*+json\":{\"schema\":true}}"),
        "/pets",
        "get",
        r
      )
        .path("state")
        .asText()
    );
  }
}
