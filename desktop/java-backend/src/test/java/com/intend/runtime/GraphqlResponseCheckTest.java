package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class GraphqlResponseCheckTest {

  String sdl =
    "type Query{projects:[Project!]!}type Project{id:ID! count:Int title:String status:State}enum State{ACTIVE CLOSED}";

  String check(String q, String body) throws Exception {
    return GraphqlResponseCheck.check(sdl, q, "", body).path("state").asText();
  }

  @Test
  void concreteAliasesListsScalarsEnumsMissingNullAndValueFree() throws Exception {
    String q = "{p:projects{id count status}}";
    assertEquals(
      "passed",
      check(q, "{\"data\":{\"p\":[{\"id\":\"1\",\"count\":2,\"status\":\"ACTIVE\"}]}}")
    );
    assertEquals(
      "violated",
      check(q, "{\"data\":{\"p\":[{\"id\":2,\"count\":\"PRIVATE\",\"status\":\"WRONG\"}]}}")
    );
    assertEquals("violated", check(q, "{\"data\":{\"p\":[{\"id\":null}]}}"));
    assertEquals("violated", check(q, "{\"data\":{}}"));
    assertFalse(
      GraphqlResponseCheck.check(
        sdl,
        q,
        "",
        "{\"data\":{\"p\":[{\"id\":\"1\",\"count\":\"PRIVATE\"}]}}"
      )
        .toString()
        .contains("PRIVATE")
    );
  }

  @Test
  void directivesFragmentsRepeatedAndServerErrorsIncomplete() throws Exception {
    assertEquals("passed", check("{projects @skip(if:true){id}}", "{\"data\":{}}"));
    assertEquals(
      "violated",
      check("{projects{...F}}fragment F on Project{id}", "{\"data\":{\"projects\":[{}]}}")
    );
    assertEquals("passed", check("{projects{id} projects{count}}", "{\"data\":{\"projects\":[]}}"));
    assertEquals(
      "incomplete",
      check("{projects{id}}", "{\"data\":null,\"errors\":[{\"message\":\"PRIVATE\"}]}")
    );
    assertEquals(
      "violated",
      check("{projects{id}}", "{\"data\":{\"projects\":null},\"errors\":[{}]}")
    );
  }

  @Test
  void invalidEnvelopeAndEmptyUnsupportedSelections() throws Exception {
    String q = "{projects{id}}";
    assertEquals("violated", check(q, "{\"data\":{\"projects\":[]},\"errors\":[]}"));
    assertEquals("violated", check(q, "{\"data\":{\"projects\":[]},\"extensions\":[]}"));
    assertEquals("violated", check(q, "{\"data\":{\"projects\":[]},\"incremental\":[]}"));
    assertEquals(
      "passed",
      check("{projects{...F}}fragment F on Project{id}", "{\"data\":{\"projects\":[]}}")
    );
    assertEquals("passed", check("{projects{id @skip(if:true)}}", "{\"data\":{\"projects\":[]}}"));
  }

  @Test
  void literalIncludeSkipAliasesAndCombinedDirectives() throws Exception {
    assertEquals("passed", check("{p:projects @include(if:false){id}}", "{\"data\":{}}"));
    assertEquals(
      "passed",
      check(
        "{p:projects @skip(if:false) @include(if:true){id}}",
        "{\"data\":{\"p\":[{\"id\":\"1\"}]}}"
      )
    );
    assertEquals("violated", check("{projects @include(if:true){id}}", "{\"data\":{}}"));
    assertEquals(
      "passed",
      check("{projects @include(if:false) @skip(if:false){id}}", "{\"data\":{}}")
    );
    assertEquals(
      "passed",
      check("{projects @skip(if:true) @include(if:true){id}}", "{\"data\":{}}")
    );
    assertEquals(
      "violated",
      check("{projects{count @skip(if:false)}}", "{\"data\":{\"projects\":[{\"count\":\"bad\"}]}}")
    );
  }

  @Test
  void variableCustomAndRepeatedSelectionsStayIncomplete() throws Exception {
    assertEquals(
      "violated",
      check("query Q($yes:Boolean! = true){projects @include(if:$yes){id}}", "{\"data\":{}}")
    );
    String custom = "directive @privateFlag on FIELD " + sdl;
    assertEquals(
      "incomplete",
      GraphqlResponseCheck.check(custom, "{projects @privateFlag{id}}", "", "{\"data\":{}}")
        .path("state")
        .asText()
    );
    assertEquals("passed", check("{projects{id} projects{count}}", "{\"data\":{\"projects\":[]}}"));
  }

  @Test
  void skippedAbstractAndCustomOutputNotTraversed() throws Exception {
    String schema =
      "scalar Secret union Result = Item type Item{id:ID} type Query{ result:Result secret:Secret }";
    assertEquals(
      "passed",
      GraphqlResponseCheck.check(
        schema,
        "{result @skip(if:true){__typename} secret @include(if:false)}",
        "",
        "{\"data\":{}}"
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "incomplete",
      GraphqlResponseCheck.check(schema, "{secret}", "", "{\"data\":{\"secret\":null}}")
        .path("state")
        .asText()
    );
  }

  @Test
  void concreteNamedInlineAndNestedFragments() throws Exception {
    String q =
      "{projects{...F ...F}} fragment F on Project{... on Project{key:id ...G}} fragment G on Project{count}";
    assertEquals("passed", check(q, "{\"data\":{\"projects\":[{\"key\":\"1\",\"count\":2}]}}"));
    assertEquals("violated", check(q, "{\"data\":{\"projects\":[{\"key\":3,\"count\":2}]}}"));
    assertEquals(
      "passed",
      check(
        "{projects{...F @skip(if:true) ... @include(if:false){id}}}fragment F on Project{id}",
        "{\"data\":{\"projects\":[{}]}}"
      )
    );
    assertEquals(
      "passed",
      check("{projects{...{id}}}", "{\"data\":{\"projects\":[{\"id\":\"1\"}]}}")
    );
  }

  @Test
  void fragmentUncertaintyAndRepeatedFieldsRemainIncomplete() throws Exception {
    String schema =
      "interface Node{id:ID}type Project implements Node{id:ID}type Query{projects:[Project]}";
    assertEquals(
      "passed",
      GraphqlResponseCheck.check(
        schema,
        "{projects{... on Node{id}}}",
        "",
        "{\"data\":{\"projects\":[]}}"
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "incomplete",
      check(
        "query Q($yes:Boolean!){projects{...F @include(if:$yes)}}fragment F on Project{id}",
        "{\"data\":{\"projects\":[]}}"
      )
    );
    assertEquals(
      "passed",
      check("{projects{id ...F}}fragment F on Project{id}", "{\"data\":{\"projects\":[]}}")
    );
    assertThrows(Exception.class, () ->
      check("{projects{...F}}fragment F on Project{...F}", "{\"data\":{}}")
    );
  }

  @Test
  void repeatedCompositeSelectionsMergeNotLoseFields() throws Exception {
    String q = "{p:projects{id} p:projects{count}}";
    assertEquals("passed", check(q, "{\"data\":{\"p\":[{\"id\":\"1\",\"count\":2}]}}"));
    assertEquals("violated", check(q, "{\"data\":{\"p\":[{\"id\":\"1\"}]}}"));
    assertEquals(
      "passed",
      check(
        "{projects{id id ...F}}fragment F on Project{id count}",
        "{\"data\":{\"projects\":[{\"id\":\"1\",\"count\":null}]}}"
      )
    );
    assertEquals(
      "passed",
      check(
        "{projects @skip(if:true){count} projects{id}}",
        "{\"data\":{\"projects\":[{\"id\":\"1\"}]}}"
      )
    );
    assertThrows(Exception.class, () -> check("{projects{x:id x:count}}", "{\"data\":{}}"));
  }

  @Test
  void deeplyRepeatedNestedSelectionsAndBounds() throws Exception {
    String schema = "type Query{node:Node}type Node{a:Int b:Int child:Node}";
    String q = "{node{child{a}} node{child{b}}}";
    assertEquals(
      "passed",
      GraphqlResponseCheck.check(
        schema,
        q,
        "",
        "{\"data\":{\"node\":{\"child\":{\"a\":1,\"b\":2}}}}"
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "violated",
      GraphqlResponseCheck.check(schema, q, "", "{\"data\":{\"node\":{\"child\":{\"a\":1}}}}")
        .path("state")
        .asText()
    );
  }

  @Test
  void rawBooleanAndDefaultDirectiveVariables() throws Exception {
    String q = "query Q($yes:Boolean! = false){projects @include(if:$yes){id}}";
    assertEquals(
      "passed",
      GraphqlResponseCheck.check(sdl, q, "Q", "{\"data\":{}}", "{}").path("state").asText()
    );
    assertEquals(
      "passed",
      GraphqlResponseCheck.check(sdl, q, "Q", "{\"data\":{}}", "{\"yes\":false}")
        .path("state")
        .asText()
    );
    assertEquals(
      "violated",
      GraphqlResponseCheck.check(sdl, q, "Q", "{\"data\":{}}", "{\"yes\":true}")
        .path("state")
        .asText()
    );
    for (String variable : java.util.List.of("null", "\"true\"", "\"{{PRIVATE}}\"")) {
      var report = GraphqlResponseCheck.check(
        sdl,
        q,
        "Q",
        "{\"data\":{}}",
        "{\"yes\":" + variable + "}"
      );
      assertEquals("incomplete", report.path("state").asText());
      assertFalse(report.toString().contains("PRIVATE"));
    }
    assertEquals(
      "incomplete",
      check("query Q($yes:Boolean!){projects @include(if:$yes){id}}", "{\"data\":{}}")
    );
  }

  @Test
  void directiveVariablesAreSelectedOperationAndFragmentAware() throws Exception {
    String q =
      "query A($yes:Boolean! = false){projects{...F @include(if:$yes)}}query B($yes:Boolean! = true){projects{...F @skip(if:$yes)}}fragment F on Project{id}";
    assertEquals(
      "passed",
      GraphqlResponseCheck.check(sdl, q, "A", "{\"data\":{\"projects\":[{}]}}", "{}")
        .path("state")
        .asText()
    );
    assertEquals(
      "passed",
      GraphqlResponseCheck.check(sdl, q, "B", "{\"data\":{\"projects\":[{}]}}", "{}")
        .path("state")
        .asText()
    );
    assertThrows(Exception.class, () -> GraphqlResponseCheck.check(sdl, q, "B", "{}", "[]"));
  }

  @Test
  void abstractConditionsUseKnownConcreteSchemaMembership() throws Exception {
    String schema =
      "interface Node{id:ID} type Project implements Node{id:ID count:Int} type Other{id:ID} union Choice = Project | Other type Query{projects:[Project]}";
    String q = "{projects{...N ... on Choice{... on Project{count}}}}fragment N on Node{id}";
    assertEquals(
      "passed",
      GraphqlResponseCheck.check(
        schema,
        q,
        "",
        "{\"data\":{\"projects\":[{\"id\":\"1\",\"count\":2}]}}"
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "violated",
      GraphqlResponseCheck.check(schema, q, "", "{\"data\":{\"projects\":[{\"count\":2}]}}")
        .path("state")
        .asText()
    );
    assertEquals(
      "passed",
      GraphqlResponseCheck.check(schema, q, "", "{\"data\":{\"projects\":[]}}")
        .path("state")
        .asText()
    );
  }

  @Test
  void actualAbstractOutputsStillIncomplete() throws Exception {
    String schema = "interface Node{id:ID}type Project implements Node{id:ID}type Query{node:Node}";
    assertEquals(
      "incomplete",
      GraphqlResponseCheck.check(
        schema,
        "{node{... on Project{id}}}",
        "",
        "{\"data\":{\"node\":{\"id\":\"1\"}}}"
      )
        .path("state")
        .asText()
    );
  }

  @Test
  void selectedTypenameChecksAbstractShapesButNeverClaimsRuntimeTruth() throws Exception {
    String schema =
      "interface Node{id:ID!} type Project implements Node{id:ID! count:Int}type Other implements Node{id:ID!}type Query{node:Node}";
    String q = "{node{kind:__typename id ... on Project{count}}}";
    assertEquals(
      "incomplete",
      GraphqlResponseCheck.check(
        schema,
        q,
        "",
        "{\"data\":{\"node\":{\"kind\":\"Project\",\"id\":\"1\",\"count\":2}}}"
      )
        .path("state")
        .asText()
    );
    for (String body : java.util.List.of(
      "{\"kind\":\"Project\",\"id\":1,\"count\":2}",
      "{\"kind\":\"Project\",\"id\":\"1\"}",
      "{\"kind\":\"Query\",\"id\":\"1\"}",
      "{\"kind\":null}",
      "{}"
    ))
      assertEquals(
        "violated",
        GraphqlResponseCheck.check(schema, q, "", "{\"data\":{\"node\":" + body + "}}")
          .path("state")
          .asText()
      );
    assertEquals(
      "incomplete",
      GraphqlResponseCheck.check(
        schema,
        q,
        "",
        "{\"data\":{\"node\":{\"kind\":\"Other\",\"id\":\"1\"}}}"
      )
        .path("state")
        .asText()
    );
  }

  @Test
  void unionTypenameAliasesMustAgreeAndUnselectedValueIsNotUsed() throws Exception {
    String schema =
      "union Choice = Project | Other type Project{id:ID}type Other{name:String}type Query{items:[Choice]}";
    assertEquals(
      "incomplete",
      GraphqlResponseCheck.check(
        schema,
        "{items{__typename ... on Project{id}}}",
        "",
        "{\"data\":{\"items\":[{\"__typename\":\"Project\",\"id\":\"1\"}]}}"
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "violated",
      GraphqlResponseCheck.check(
        schema,
        "{items{a:__typename b:__typename}}",
        "",
        "{\"data\":{\"items\":[{\"a\":\"Project\",\"b\":\"Other\"}]}}"
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "incomplete",
      GraphqlResponseCheck.check(
        schema,
        "{items{... on Project{id}}}",
        "",
        "{\"data\":{\"items\":[{\"__typename\":\"Project\",\"id\":3}]}}"
      )
        .path("state")
        .asText()
    );
    assertEquals(
      "incomplete",
      GraphqlResponseCheck.check(
        schema,
        "{items{__typename @skip(if:true)}}",
        "",
        "{\"data\":{\"items\":[{\"__typename\":\"bad\"}]}}"
      )
        .path("state")
        .asText()
    );
  }

  @Test
  void boundsInvalidSchemaAndTypes() throws Exception {
    assertThrows(Exception.class, () -> check("{missing}", "{}"));
    assertThrows(Exception.class, () -> check("{projects{id}}", "[]"));
    String body =
      "{\"data\":{\"projects\":[" +
      String.join(",", java.util.Collections.nCopies(6000, "{\"id\":\"1\"}")) +
      "]}}";
    assertThrows(Exception.class, () -> check("{projects{id}}", body));
  }
}
