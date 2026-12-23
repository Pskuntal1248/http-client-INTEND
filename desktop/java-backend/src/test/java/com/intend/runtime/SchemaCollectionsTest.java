package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class SchemaCollectionsTest {

  @Test
  void uniqueNumericObjectsAndBound() throws Exception {
    assertEquals(
      "violated",
      SchemaCheck.check(SchemaCheck.parse("{\"uniqueItems\":true}"), SchemaCheck.parse("[1,1.0]"))
        .path("state")
        .asText()
    );
    assertEquals(
      "violated",
      SchemaCheck.check(
        SchemaCheck.parse("{\"uniqueItems\":true}"),
        SchemaCheck.parse("[{\"a\":1,\"b\":2},{\"b\":2,\"a\":1}]")
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "passed",
      SchemaCheck.check(SchemaCheck.parse("{\"uniqueItems\":true}"), SchemaCheck.parse("[1,2,3]"))
        .path("state")
        .asText()
    );
    var data = Json.arr();
    for (int i = 0; i < 1001; i++) data.add(i);
    assertEquals(
      "incomplete",
      SchemaCheck.check(SchemaCheck.parse("{\"uniqueItems\":true}"), data).path("state").asText()
    );
  }

  @Test
  void containsCountUnknownAndDependencies() throws Exception {
    var schema = SchemaCheck.parse(
      "{\"contains\":{\"type\":\"integer\"},\"minContains\":2,\"maxContains\":2}"
    );
    assertEquals(
      "passed",
      SchemaCheck.check(schema, SchemaCheck.parse("[1,\"x\",2]")).path("state").asText()
    );
    assertEquals(
      "violated",
      SchemaCheck.check(schema, SchemaCheck.parse("[1,2,3]")).path("state").asText()
    );
    assertEquals(
      "incomplete",
      SchemaCheck.check(
        SchemaCheck.parse("{\"contains\":{\"pattern\":\"(?=x)\"}}"),
        SchemaCheck.parse("[\"x\"]")
      )
        .path("state")
        .asText()
    );
    var dep = SchemaCheck.parse("{\"dependentRequired\":{\"credit\":[\"billing\"]}}");
    assertEquals(
      "violated",
      SchemaCheck.check(dep, SchemaCheck.parse("{\"credit\":\"private\"}")).path("state").asText()
    );
    assertEquals("passed", SchemaCheck.check(dep, SchemaCheck.parse("{}")).path("state").asText());
    assertEquals(
      "passed",
      SchemaCheck.check(dep, SchemaCheck.parse("{\"credit\":1,\"billing\":2}"))
        .path("state")
        .asText()
    );
  }
}
