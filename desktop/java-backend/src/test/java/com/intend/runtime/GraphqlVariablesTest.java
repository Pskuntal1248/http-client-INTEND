package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class GraphqlVariablesTest {

  String schema =
    "scalar Date\nenum Choice { A B }\ninput Input { id:ID!, n:Int=2, choices:[Choice!]!, date:Date }\ntype Query { one(input:Input!,n:Int!,flag:Boolean!,text:String!):String }";
  String query =
    "query One($input:Input!,$n:Int!=3,$flag:Boolean!,$text:String!){one(input:$input,n:$n,flag:$flag,text:$text)}";

  String state(String vars) throws Exception {
    return GraphqlVariables.check(schema, query, "One", vars).path("state").asText();
  }

  @Test
  void selectedVariableDefaultsSingletonListExactIntegerAndTypes() throws Exception {
    assertEquals(
      "passed",
      state(
        "{\"input\":{\"id\":9007199254740993,\"choices\":\"A\"},\"flag\":true,\"text\":\"x\",\"extra\":1}"
      )
    );
    assertEquals(
      "violated",
      state(
        "{\"input\":{\"id\":1,\"choices\":[null]},\"n\":2147483648,\"flag\":\"true\",\"text\":1}"
      )
    );
    assertEquals(
      "passed",
      state("{\"input\":{\"id\":1.0,\"choices\":[\"A\"]},\"n\":2.0,\"flag\":true,\"text\":\"x\"}")
    );
    assertEquals("violated", state("{}"));
    assertEquals(
      "violated",
      state(
        "{\"input\":{\"id\":1,\"choices\":[\"WRONG\"],\"unknown\":1},\"flag\":true,\"text\":\"x\"}"
      )
    );
  }

  @Test
  void customScalarAndTemplatesIncompleteValuesOmittedAndBounds() throws Exception {
    String vars =
      "{\"input\":{\"id\":\"private-id\",\"choices\":[\"A\"],\"date\":\"private-date\"},\"flag\":true,\"text\":\"{{name}}\"}";
    var report = GraphqlVariables.check(schema, query, "One", vars);
    assertEquals("incomplete", report.path("state").asText());
    assertFalse(report.toString().contains("private-id"));
    assertFalse(report.toString().contains("private-date"));
    assertFalse(report.toString().contains("{{name}}"));
    assertThrows(Exception.class, () -> state("[]"));
    assertThrows(Exception.class, () -> state("x".repeat(65537)));
    assertThrows(Exception.class, () ->
      GraphqlVariables.check(schema, query + " query Other { __typename }", "", "{}")
    );
  }
}
