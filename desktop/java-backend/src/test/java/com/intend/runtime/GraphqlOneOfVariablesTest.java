package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class GraphqlOneOfVariablesTest {

  final String schema =
      "scalar Secret input Find @oneOf { id:ID name:String private:Secret } input Wrapper { find:Find } type Query { x(find:Find,wrapper:Wrapper):String }",
    query = "query Q($find:Find,$wrapper:Wrapper){x(find:$find,wrapper:$wrapper)}";

  String state(String vars) throws Exception {
    return GraphqlVariables.check(schema, query, "Q", vars).path("state").asText();
  }

  @Test
  void exactlyOneNonNullKnownFieldAndNullableContainer() throws Exception {
    for (String vars : new String[] {
      "{}",
      "{\"find\":null}",
      "{\"find\":{\"id\":1}}",
      "{\"find\":{\"name\":\"PRIVATE_NAME\"}}",
    })
      assertEquals("passed", state(vars));
    for (String vars : new String[] {
      "{\"find\":{}}",
      "{\"find\":{\"id\":null}}",
      "{\"find\":{\"id\":1,\"name\":null}}",
      "{\"find\":{\"unknown\":1}}",
      "{\"find\":[]}",
      "{\"find\":{\"name\":3}}",
    })
      assertEquals("violated", state(vars));
  }

  @Test
  void nestedPathAndCustomScalarTemplateStayIncomplete() throws Exception {
    var report = GraphqlVariables.check(
      schema,
      query,
      "Q",
      "{\"wrapper\":{\"find\":{\"name\":null}}}"
    );
    assertEquals("$variables/wrapper/find", report.at("/issues/0/path").asText());
    assertEquals("incomplete", state("{\"find\":{\"private\":\"PRIVATE_VALUE\"}}"));
    assertEquals("incomplete", state("{\"find\":{\"name\":\"{{PRIVATE_TEMPLATE}}\"}}"));
    assertFalse(
      GraphqlVariables.check(schema, query, "Q", "{\"find\":{\"name\":33}}")
        .toString()
        .contains("33")
    );
  }
}
