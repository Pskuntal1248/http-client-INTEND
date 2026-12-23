package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class GraphqlSchemaTest {

  @Test
  void readsRealSdlObjectsInputsEnumsUnionsAndDescriptions() {
    var result = GraphqlSchema.inspect(
      "\"Project reads\" type Query { project(id: ID!): Project } type Project { id: ID! title: String } input Filter { name: String } enum State { READY DONE } union Result = Project scalar Date"
    );
    assertEquals(6, result.path("count").asInt());
    assertEquals("Project reads", result.path("types").get(0).path("description").asText());
    assertEquals(
      "project(id:ID!):Project",
      result.path("types").get(0).path("fields").get(0).path("signature").asText().replace(" ", "")
    );
  }

  @Test
  void rejectsMalformedDuplicateOversizedOrDeepSdl() {
    for (String text : new String[] {
      "type Query {",
      "type Query{x:Int} type Query{x:Int}",
      "x".repeat(1024 * 1024 + 1),
      "type Query { x:" + "[".repeat(150) + "Int" + "]".repeat(150) + "}",
    })
      assertThrows(IllegalArgumentException.class, () -> GraphqlSchema.inspect(text));
  }

  @Test
  void doesNotExecuteImportedUrlsOrDirectives() {
    var result = GraphqlSchema.inspect(
      "directive @link(url: String) on SCHEMA schema @link(url: \"https://example.invalid/no-fetch\") { query: Query } type Query { value: String }"
    );
    assertTrue(result.path("message").asText().contains("No introspection or network"));
  }

  @Test
  void validatesLocalStructureWithoutRunningQueries() {
    assertTrue(
      GraphqlSchema.validate(
        "scalar Date interface Named {name:String} type Project implements Named{name:String created:Date} type Query {project:Project}"
      )
        .path("valid")
        .asBoolean()
    );
    var unknown = GraphqlSchema.validate("type Query {missing:Absent}");
    assertFalse(unknown.path("valid").asBoolean());
    assertFalse(unknown.path("errors").isEmpty());
    assertFalse(GraphqlSchema.validate("type Project {id:ID}").path("valid").asBoolean());
    assertFalse(
      GraphqlSchema.validate(
        "interface Named{name:String} type Project implements Named{id:ID} type Query{p:Project}"
      )
        .path("valid")
        .asBoolean()
    );
    assertThrows(IllegalArgumentException.class, () ->
      GraphqlSchema.validate(" ".repeat(256 * 1024 + 1))
    );
  }
}
