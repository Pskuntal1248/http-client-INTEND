package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import graphql.language.*;
import graphql.parser.*;
import graphql.schema.*;
import graphql.schema.idl.*;
import java.util.*;

/** Offline variable input shape/coercion subset. Never executes resolvers or custom scalars. */
final class GraphqlVariables {

  final ArrayNode issues = Json.arr(),
    unknown = Json.arr();
  int work;

  static ObjectNode check(
    String sdl,
    String query,
    String operation,
    String variables
  ) throws Exception {
    Json.require(
      GraphqlQueryCheck.check(sdl, query, operation).path("valid").asBoolean(),
      "Fix static query before variable check"
    );
    Json.require(
      variables.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 65536,
      "Variables bound64KB"
    );
    JsonNode values = SchemaCheck.parse(variables);
    Json.require(values != null && values.isObject(), "Variables must a JSON object");
    var schema = GraphqlDraft.schema(sdl);
    var doc = Parser.parse(
      ParserEnvironment.newParserEnvironment()
        .document(query)
        .parserOptions(GraphqlSchema.OPTIONS)
        .build()
    );
    List<OperationDefinition> ops = doc.getDefinitionsOfType(OperationDefinition.class);
    var selected = operation.isBlank()
      ? ops.get(0)
      : ops
          .stream()
          .filter(o -> operation.equals(o.getName()))
          .findFirst()
          .orElseThrow();
    Json.require(selected.getVariableDefinitions().size() <= 100, "Variable definition bound100");
    GraphqlVariables c = new GraphqlVariables();
    for (var variable : selected.getVariableDefinitions()) {
      String name = variable.getName();
      GraphQLInputType type = resolve(schema, variable.getType());
      boolean has = values.has(name);
      if (!has && variable.getDefaultValue() != null) continue;
      c.walk(type, has ? values.get(name) : null, "$variables/" + SchemaCheck.escape(name), 0);
    }
    ObjectNode result = Json.obj()
      .put("format", "intend-local-graphql-variables-v1")
      .put(
        "state",
        !c.issues.isEmpty() ? "violated" : !c.unknown.isEmpty() ? "incomplete" : "passed"
      )
      .put(
        "note",
        "Offline selected operation variable subset against session SDL,not expanded wire values. Builtin scalar/enum/list/input object/non-null and OneOf input exact-one-nonnull field subset only. Missing defaults not evaluated here;static query/schema checker handles literal validity. Custom scalars/template values incomplete,never executed. No resolver/network/auth/cost/live schema assurance. Extra unreferenced variables ignored per GraphQL input semantics. Names/paths may be private;values omitted."
      );
    result.set("issues", c.issues);
    result.set("unsupported", c.unknown);
    return result;
  }

  static GraphQLInputType resolve(GraphQLSchema schema, Type<?> type) {
    if (type instanceof NonNullType n) return GraphQLNonNull.nonNull(resolve(schema, n.getType()));
    if (type instanceof ListType l) return GraphQLList.list(resolve(schema, l.getType()));
    var result = schema.getType(((TypeName) type).getName());
    Json.require(result instanceof GraphQLInputType, "Unknown input type");
    return (GraphQLInputType) result;
  }

  void add(ArrayNode list, String path, String code) {
    Json.require(list.size() < 100, "Variable issues bound100");
    list.add(Json.obj().put("path", path).put("code", code));
  }

  void walk(GraphQLInputType type, JsonNode value, String path, int depth) {
    Json.require(++work <= 10000 && depth <= 32, "Variable work/depth bound");
    if (value != null && value.isTextual() && value.asText().contains("{{")) {
      add(unknown, path, "template-not-expanded");
      return;
    }
    if (type instanceof GraphQLNonNull n) {
      if (value == null || value.isNull()) {
        add(issues, path, "required-non-null");
        return;
      }
      walk((GraphQLInputType) n.getWrappedType(), value, path, depth + 1);
      return;
    }
    if (value == null || value.isNull()) return;
    if (type instanceof GraphQLList list) {
      GraphQLInputType item = (GraphQLInputType) list.getWrappedType();
      if (value.isArray()) {
        for (int i = 0; i < value.size(); i++) walk(item, value.get(i), path + "/" + i, depth + 1);
      } else walk(item, value, path + "/0", depth + 1);
      return;
    }
    if (type instanceof GraphQLInputObjectType object) {
      if (object.isOneOf() && value.isObject()) {
        if (value.size() != 1) add(issues, path, "oneOf-exactly-one-field-required");
        else if (value.elements().next().isNull()) add(
          issues,
          path,
          "oneOf-selected-field-must-be-nonnull"
        );
      }
      if (!value.isObject()) {
        add(issues, path, "input-object-required");
        return;
      }
      var keys = value.fieldNames();
      while (keys.hasNext()) {
        String key = keys.next();
        Json.require(++work <= 10000, "Variable work bound");
        if (object.getFieldDefinition(key) == null) add(
          issues,
          path + "/" + SchemaCheck.escape(key),
          "unknown-input-field"
        );
      }
      for (var field : object.getFieldDefinitions()) {
        if (!value.has(field.getName()) && field.hasSetDefaultValue()) continue;
        walk(
          field.getType(),
          value.get(field.getName()),
          path + "/" + SchemaCheck.escape(field.getName()),
          depth + 1
        );
      }
      return;
    }
    if (type instanceof GraphQLEnumType enumeration) {
      if (!value.isTextual() || enumeration.getValue(value.asText()) == null) add(
        issues,
        path,
        "enum-value"
      );
      return;
    }
    String scalar = ((GraphQLNamedType) type).getName();
    boolean valid;
    switch (scalar) {
      case "Int" -> valid =
        value.isNumber() &&
        value.decimalValue().stripTrailingZeros().scale() <= 0 &&
        value.decimalValue().compareTo(java.math.BigDecimal.valueOf(Integer.MIN_VALUE)) >= 0 &&
        value.decimalValue().compareTo(java.math.BigDecimal.valueOf(Integer.MAX_VALUE)) <= 0;
      case "Float" -> valid = value.isNumber() && Double.isFinite(value.doubleValue());
      case "String" -> valid = value.isTextual();
      case "Boolean" -> valid = value.isBoolean();
      case "ID" -> valid =
        value.isTextual() ||
        (value.isNumber() && value.decimalValue().stripTrailingZeros().scale() <= 0);
      default -> {
        add(unknown, path, "custom-scalar-not-evaluated");
        return;
      }
    }
    if (!valid) add(issues, path, "builtin-scalar-type-or-range");
  }
}
