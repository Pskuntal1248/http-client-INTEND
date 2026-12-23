package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class GraphqlQueryCheckTest {

  static final String SDL =
    "type Query { hello(name:String!):String! user:User } type User{id:ID! name:String} type Mutation{change(name:String!):String}";

  @Test
  void staticQueryMutationFragmentsAndPrivateLiteralReports() {
    assertTrue(
      GraphqlQueryCheck.check(
        SDL,
        "query Q($name:String!){hello(name:$name) user{...U}} fragment U on User{id name}",
        "Q"
      )
        .path("valid")
        .asBoolean()
    );
    assertTrue(
      GraphqlQueryCheck.check(SDL, "mutation M {change(name:\"private-literal\")}", "M")
        .path("valid")
        .asBoolean()
    );
    var bad = GraphqlQueryCheck.check(
      SDL,
      "{hello(name:12) unknown(secret:\"private-literal\") user}",
      ""
    );
    assertFalse(bad.path("valid").asBoolean());
    assertTrue(bad.path("issueCount").asInt() >= 3);
    assertFalse(bad.toString().contains("private-literal"));
    assertTrue(bad.path("issues").get(0).path("locations").size() > 0);
  }

  @Test
  void selectionsSyntaxBoundsAndNonExecutableRefuse() {
    assertThrows(Exception.class, () ->
      GraphqlQueryCheck.check(SDL, "query A{user{id}} query B{user{name}}", "")
    );
    assertThrows(Exception.class, () -> GraphqlQueryCheck.check(SDL, "query A{user{id}}", "B"));
    assertThrows(Exception.class, () ->
      GraphqlQueryCheck.check(SDL, "type Private {a:String}", "")
    );
    assertThrows(Exception.class, () ->
      GraphqlQueryCheck.check(SDL, "{unknown(\"private-value\")}", "")
    );
    assertThrows(Exception.class, () -> GraphqlQueryCheck.check(SDL, " ".repeat(65537), ""));
    assertThrows(Exception.class, () ->
      GraphqlQueryCheck.check("type Query{hello:Missing}", "{hello}", "")
    );
    assertFalse(
      GraphqlQueryCheck.check(SDL, "query A($x:Int){hello(name:$x)}", "A").path("valid").asBoolean()
    );
  }
}
