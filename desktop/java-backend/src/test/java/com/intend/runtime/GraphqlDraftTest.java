package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class GraphqlDraftTest {

  static final String SDL =
    "schema{query:Read mutation:Write} type Read{user(id:ID!,optional:String,defaulted:Int!=7):User scalar:String} type Write{change(input:Input!):User} type User{id:ID!} input Input{name:String!}";

  @Test
  void localQueryMutationRequiredNoInventedValues() throws Exception {
    var roots = GraphqlDraft.roots(SDL);
    assertEquals(3, roots.path("operations").size());
    var query = GraphqlDraft.draft(SDL, "query", "user");
    assertEquals("{}", query.path("variables").asText());
    assertEquals(1, query.path("requiredVariables").size());
    assertTrue(query.path("body").asText().contains("$id: ID!"));
    assertTrue(query.path("body").asText().contains("__typename"));
    assertFalse(query.path("body").asText().contains("optional"));
    assertFalse(query.path("body").asText().contains("defaulted"));
    assertTrue(
      GraphqlQueryCheck.check(SDL, query.path("body").asText(), "IntendDraft")
        .path("valid")
        .asBoolean()
    );
    var mutation = GraphqlDraft.draft(SDL, "mutation", "change");
    assertTrue(mutation.path("body").asText().startsWith("mutation"));
    assertEquals("Input!", mutation.path("requiredVariables").get(0).path("type").asText());
    assertFalse(
      GraphqlDraft.draft(SDL, "query", "scalar").path("body").asText().contains("__typename")
    );
  }

  @Test
  void badOperationFieldAndSchemaRefuse() {
    assertThrows(Exception.class, () -> GraphqlDraft.draft(SDL, "subscription", "user"));
    assertThrows(Exception.class, () -> GraphqlDraft.draft(SDL, "query", "missing"));
    assertThrows(Exception.class, () ->
      GraphqlDraft.draft("type Query{a:String}", "mutation", "a")
    );
    assertThrows(Exception.class, () -> GraphqlDraft.roots("type Query{a:Missing}"));
  }
}
