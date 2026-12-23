package com.intend.runtime;

import com.fasterxml.jackson.databind.node.*;
import graphql.schema.*;
import graphql.schema.idl.*;
import java.util.*;

/** Local schema-root operation drafts. No value inference, network or apply. */
final class GraphqlDraft {

  static GraphQLSchema schema(String sdl) {
    Json.require(
      GraphqlSchema.validate(sdl).path("valid").asBoolean(),
      "Fix SDL structure before drafting"
    );
    return new SchemaGenerator().makeExecutableSchema(
      SchemaGenerator.Options.defaultOptions().captureAstDefinitions(false),
      new SchemaParser().parse(new java.io.StringReader(sdl), GraphqlSchema.OPTIONS),
      RuntimeWiring.MOCKED_WIRING
    );
  }

  static ObjectNode roots(String sdl) {
    var schema = schema(sdl);
    ArrayNode list = Json.arr();
    for (String kind : List.of("query", "mutation")) {
      GraphQLObjectType root = kind.equals("query")
        ? schema.getQueryType()
        : schema.getMutationType();
      if (root == null) continue;
      for (var field : root.getFieldDefinitions()) {
        Json.require(list.size() < 500, "Root operation limit500");
        list.add(Json.obj().put("kind", kind).put("field", field.getName()));
      }
    }
    return Json.obj().set("operations", list);
  }

  static ObjectNode draft(String sdl, String kind, String field) {
    Json.require(Set.of("query", "mutation").contains(kind), "Query/mutation only");
    var schema = schema(sdl);
    var root = kind.equals("query") ? schema.getQueryType() : schema.getMutationType();
    Json.require(root != null, "Selected operation root missing");
    var selected = root.getFieldDefinition(field);
    Json.require(selected != null, "Choose current root field");
    Json.require(selected.getArguments().size() <= 50, "Operation argument limit50");
    List<String> definitions = new ArrayList<>(),
      args = new ArrayList<>();
    ArrayNode required = Json.arr();
    for (var argument : selected.getArguments()) {
      if (
        !(argument.getType() instanceof GraphQLNonNull) || argument.hasSetDefaultValue()
      ) continue;
      String name = argument.getName();
      definitions.add("$" + name + ": " + GraphQLTypeUtil.simplePrint(argument.getType()));
      args.add(name + ": $" + name);
      required.add(
        Json.obj().put("name", name).put("type", GraphQLTypeUtil.simplePrint(argument.getType()))
      );
    }
    var base = GraphQLTypeUtil.unwrapAll(selected.getType());
    String operation = "IntendDraft",
      query =
        kind +
        " " +
        operation +
        (definitions.isEmpty() ? "" : "(" + String.join(", ", definitions) + ")") +
        " {\n  " +
        field +
        (args.isEmpty() ? "" : "(" + String.join(", ", args) + ")") +
        (base instanceof GraphQLCompositeType ? " { __typename }" : "") +
        "\n}";
    Json.require(query.length() <= 65536, "Draft exceeds64KB");
    Json.require(
      GraphqlQueryCheck.check(sdl, query, operation).path("valid").asBoolean(),
      "Generated draft did not pass local static validation"
    );
    ObjectNode out = Json.obj()
      .put("body", query)
      .put("operationName", operation)
      .put("variables", "{}")
      .put(
        "note",
        "Draft only. Required variable values intentionally not invented;fill them manually before send. Optional arguments omitted;composite result selects __typename only. Mutation may change server data/incur costs. Review full before/after before applying. No send/save."
      );
    out.set("requiredVariables", required);
    return out;
  }
}
