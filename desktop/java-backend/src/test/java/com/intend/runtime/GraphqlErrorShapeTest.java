package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class GraphqlErrorShapeTest {

  String state(String fields) throws Exception {
    return GraphqlResponseCheck.check(
      "type Query{x:Int}",
      "{x}",
      "",
      "{\"data\":{\"x\":null},\"errors\":[{\"message\":\"PRIVATE_ERROR\"" + fields + "}]}"
    )
      .path("state")
      .asText();
  }

  @Test
  void positiveLocationsAndTypedPathsRemainIncompleteNotPassed() throws Exception {
    assertEquals(
      "incomplete",
      state(
        ",\"locations\":[{\"line\":1,\"column\":2}],\"path\":[\"x\",0],\"extensions\":{\"code\":\"PRIVATE_CODE\"}"
      )
    );
    assertEquals("incomplete", state(",\"locations\":[],\"path\":[]"));
  }

  @Test
  void invalidErrorMetadataViolated() throws Exception {
    for (String fields : new String[] {
      ",\"locations\":{}",
      ",\"locations\":[{\"line\":0,\"column\":1}]",
      ",\"locations\":[{\"line\":1,\"column\":1.2}]",
      ",\"locations\":[null]",
      ",\"path\":\"x\"",
      ",\"path\":[-1]",
      ",\"path\":[null]",
      ",\"path\":[1.5]",
      ",\"extensions\":[]",
    })
      assertEquals("violated", state(fields));
  }

  @Test
  void diagnosticsAreValueFreeAndBounded() throws Exception {
    var report = GraphqlResponseCheck.check(
      "type Query{x:Int}",
      "{x}",
      "",
      "{\"data\":{\"x\":null},\"errors\":[{\"message\":\"PRIVATE_ERROR\",\"path\":[\"PRIVATE_PATH\",false]}]}"
    );
    assertFalse(report.toString().contains("PRIVATE"));
    assertEquals("$/errors/0/path/1", report.at("/issues/0/path").asText());
    String many = ",\"path\":[" + String.join(",", java.util.Collections.nCopies(10001, "0")) + "]";
    assertThrows(Exception.class, () -> state(many));
  }
}
