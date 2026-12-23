package com.intend.runtime;

import com.fasterxml.jackson.databind.node.*;
import graphql.language.*;
import graphql.parser.*;
import graphql.schema.idl.*;
import graphql.validation.*;
import java.util.*;

/** Offline static document validation,never query execution or variable-value coercion. */
final class GraphqlQueryCheck {

  static ObjectNode check(String sdl, String query, String operation) {
    Json.require(
      query.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 65536 &&
        !query.isBlank() &&
        operation.length() <= 200,
      "Query must be nonemptywithin64KB,operationnamewithin200"
    );
    ObjectNode schemaCheck = GraphqlSchema.validate(sdl);
    Json.require(
      schemaCheck.path("valid").asBoolean(),
      "Fix local SDL structure before query check"
    );
    Document doc;
    try {
      doc = Parser.parse(
        ParserEnvironment.newParserEnvironment()
          .document(query)
          .parserOptions(GraphqlSchema.OPTIONS)
          .build()
      );
    } catch (Exception error) {
      throw new IllegalArgumentException(
        "GraphQL document syntax invalid/exceeds bounds. Source values omitted."
      );
    }
    Json.require(doc.getDefinitions().size() <= 100, "GraphQL document exceeds100definitions");
    List<OperationDefinition> operations = new ArrayList<>();
    for (var def : doc.getDefinitions()) {
      Json.require(
        def instanceof OperationDefinition || def instanceof FragmentDefinition,
        "Executable document only,no SDLdefinitions"
      );
      if (def instanceof OperationDefinition op) operations.add(op);
    }
    Json.require(!operations.isEmpty(), "No executable operation");
    Json.require(
      !operation.isBlank() || operations.size() == 1,
      "Select operation name for multi-operation document"
    );
    Json.require(
      operation.isBlank() ||
        operations
          .stream()
          .filter(o -> operation.equals(o.getName()))
          .count() == 1,
      "Selected operation missing/ambiguous"
    );
    var registry = new SchemaParser().parse(new java.io.StringReader(sdl), GraphqlSchema.OPTIONS);
    var schema = new SchemaGenerator().makeExecutableSchema(
      SchemaGenerator.Options.defaultOptions().captureAstDefinitions(false),
      registry,
      RuntimeWiring.MOCKED_WIRING
    );
    var errors = new Validator().validateDocument(schema, doc, Locale.ROOT);
    Json.require(errors.size() <= 100, "Query check exceeds100errors;split document");
    ArrayNode issues = Json.arr();
    for (var error : errors) {
      ObjectNode issue = Json.obj().put("type", error.getValidationErrorType().toString());
      ArrayNode locations = Json.arr();
      if (error.getLocations() != null) for (var l : error.getLocations())
        locations.add(Json.obj().put("line", l.getLine()).put("column", l.getColumn()));
      issue.set("locations", locations);
      issues.add(issue);
    }
    ObjectNode result = Json.obj()
      .put("format", "intend-local-graphql-query-check-v1")
      .put("valid", errors.isEmpty())
      .put("operationCount", operations.size())
      .put("issueCount", issues.size())
      .put(
        "note",
        "Offline static whole-document check only. No query/resolver/network/introspection executed. No variable-value coercion,custom scalar semantics,authorization,cost or live server/schema compatibility check. Error messages omitted to avoid literal/source-value disclosure;types and line/column locations only. Session SDL may differ from live server."
      );
    result.set("issues", issues);
    return result;
  }
}
