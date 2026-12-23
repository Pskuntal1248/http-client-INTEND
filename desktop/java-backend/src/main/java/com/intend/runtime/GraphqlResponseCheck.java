package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import graphql.language.*;
import graphql.parser.*;
import graphql.schema.*;
import java.util.*;

/** Offline concrete-selection response subset. No resolver, introspection or custom scalar execution. */
final class GraphqlResponseCheck {

  final ArrayNode issues = Json.arr(),
    unknown = Json.arr();
  int work;
  boolean errors;
  Map<String, Boolean> booleans = new LinkedHashMap<>();
  GraphQLSchema schema;
  Map<String, FragmentDefinition> fragments = new LinkedHashMap<>();

  static ObjectNode check(
    String sdl,
    String query,
    String operation,
    String response
  ) throws Exception {
    return check(sdl, query, operation, response, "{}");
  }

  static ObjectNode check(
    String sdl,
    String query,
    String operation,
    String response,
    String variables
  ) throws Exception {
    Json.require(
      GraphqlQueryCheck.check(sdl, query, operation).path("valid").asBoolean(),
      "Fix static query before response check"
    );
    Json.require(
      response.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 2 * 1024 * 1024,
      "Response bound2MB"
    );
    JsonNode body = SchemaCheck.parse(response);
    Json.require(body != null && body.isObject(), "GraphQL response must be JSON object");
    var schema = GraphqlDraft.schema(sdl);
    Document doc = Parser.parse(
      ParserEnvironment.newParserEnvironment()
        .document(query)
        .parserOptions(GraphqlSchema.OPTIONS)
        .build()
    );
    var ops = doc.getDefinitionsOfType(OperationDefinition.class);
    var selected = operation.isBlank()
      ? ops.get(0)
      : ops
          .stream()
          .filter(o -> operation.equals(o.getName()))
          .findFirst()
          .orElseThrow();
    GraphqlResponseCheck c = new GraphqlResponseCheck();
    c.schema = schema;
    Json.require(
      variables.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 65536,
      "Directive variables bound64KB"
    );
    JsonNode rawVariables = SchemaCheck.parse(variables);
    Json.require(
      rawVariables != null && rawVariables.isObject(),
      "Directive variables must be JSON object"
    );
    Json.require(selected.getVariableDefinitions().size() <= 100, "Variable definitions bound100");
    for (VariableDefinition definition : selected.getVariableDefinitions()) {
      JsonNode raw = rawVariables.get(definition.getName());
      if (raw != null && raw.isBoolean()) c.booleans.put(definition.getName(), raw.asBoolean());
      else if (
        raw == null && definition.getDefaultValue() instanceof BooleanValue defaultValue
      ) c.booleans.put(definition.getName(), defaultValue.isValue());
    }
    for (FragmentDefinition fragment : doc.getDefinitionsOfType(FragmentDefinition.class))
      c.fragments.put(fragment.getName(), fragment);
    body.fieldNames().forEachRemaining(k -> {
      if (!Set.of("data", "errors", "extensions").contains(k)) c.add(
        c.issues,
        "$",
        "unexpected-envelope-entry"
      );
    });
    if (body.has("extensions") && !body.path("extensions").isObject()) c.add(
      c.issues,
      "$/extensions",
      "extensions-object-required"
    );
    if (body.has("errors")) {
      Json.require(body.path("errors").isArray(), "GraphQL errors must be array");
      c.errors = !body.path("errors").isEmpty();
      if (!c.errors) c.add(c.issues, "$/errors", "errors-list-must-be-nonempty");
      for (int i = 0; i < body.path("errors").size(); i++) c.error(
        body.path("errors").get(i),
        "$/errors/" + i
      );
      if (c.errors) c.add(c.unknown, "$", "response-errors-present;null-bubbling-not-evaluated");
    }
    if (!body.has("data")) {
      c.add(c.errors ? c.unknown : c.issues, "$/data", "data-missing");
    } else if (body.path("data").isNull()) {
      c.add(c.unknown, "$/data", "null-data-not-evaluated");
    } else {
      GraphQLObjectType root = switch (selected.getOperation()) {
        case QUERY -> schema.getQueryType();
        case MUTATION -> schema.getMutationType();
        case SUBSCRIPTION -> schema.getSubscriptionType();
      };
      Json.require(root != null, "Operation root missing");
      c.types(root, selected.getSelectionSet(), 0);
      if (selected.getOperation() == OperationDefinition.Operation.SUBSCRIPTION) c.add(
        c.unknown,
        "$/data",
        "subscription-stream-not-evaluated"
      );
      if (!selected.getDirectives().isEmpty()) c.add(
        c.unknown,
        "$/data",
        "operation-directives-not-evaluated"
      );
      else c.object(root, selected.getSelectionSet(), body.path("data"), "$/data", 0);
    }
    ObjectNode out = Json.obj()
      .put("format", "intend-local-graphql-response-v1")
      .put(
        "state",
        !c.issues.isEmpty() ? "violated" : !c.unknown.isEmpty() ? "incomplete" : "passed"
      )
      .put(
        "note",
        "Offline selected concrete-field response subset against session SDL/current query. Alias,list,nonnull,builtin scalar and enum shapes only. Concrete object selections support concrete/interface/union fragment conditions and statically compatible repeated-field merging;Literal/raw Boolean/default-Boolean @skip/@include evaluated without expansion;missing/null/nonBoolean/template variables and custom directives,abstract runtime resolution,custom scalars and error/null bubbling incomplete. No resolver/network/introspection,authorization,cost or live schema assurance. Abstract object shapes checked only conditionally on direct selected __typename aliases;no runtime type truth proof. No typename guessing from fields. Error locations/path/extensions shapes checked;query-location/path correspondence and null bubbling not proven. Extra response keys ignored. Paths/field names may be private;values and server errors omitted. Matching client response is a local association,not server/schema proof."
      );
    out.set("issues", c.issues);
    out.set("unsupported", c.unknown);
    return out;
  }

  void error(JsonNode error, String path) {
    bound(0);
    if (!error.isObject() || !error.path("message").isTextual()) {
      add(issues, path, "error-map-with-message-required");
      return;
    }
    if (error.has("extensions") && !error.path("extensions").isObject()) add(
      issues,
      path + "/extensions",
      "error-extensions-object-required"
    );
    if (error.has("locations")) {
      JsonNode locations = error.path("locations");
      if (!locations.isArray()) add(issues, path + "/locations", "error-locations-array-required");
      else for (int i = 0; i < locations.size(); i++) {
        bound(0);
        JsonNode location = locations.get(i);
        if (
          !location.isObject() ||
          !positive(location.path("line")) ||
          !positive(location.path("column"))
        ) add(issues, path + "/locations/" + i, "error-location-positive-line-column-required");
      }
    }
    if (error.has("path")) {
      JsonNode parts = error.path("path");
      if (!parts.isArray()) add(issues, path + "/path", "error-path-array-required");
      else for (int i = 0; i < parts.size(); i++) {
        bound(0);
        JsonNode part = parts.get(i);
        if (
          !part.isTextual() && !(part.isIntegralNumber() && part.bigIntegerValue().signum() >= 0)
        ) add(issues, path + "/path/" + i, "error-path-string-or-nonnegative-integer-required");
      }
    }
  }

  static boolean positive(JsonNode n) {
    return n.isIntegralNumber() && n.bigIntegerValue().signum() > 0;
  }

  int included(Field field) {
    return included(field.getDirectives());
  }

  int included(List<Directive> directives) {
    boolean excluded = false,
      uncertain = false;
    for (Directive directive : directives) {
      if (!Set.of("skip", "include").contains(directive.getName())) {
        uncertain = true;
        continue;
      }
      Argument argument = directive.getArgument("if");
      Boolean value =
        argument == null
          ? null
          : argument.getValue() instanceof BooleanValue literal
            ? literal.isValue()
            : argument.getValue() instanceof VariableReference reference
              ? booleans.get(reference.getName())
              : null;
      if (value == null) {
        uncertain = true;
        continue;
      }
      if (
        (directive.getName().equals("skip") && value) ||
        (directive.getName().equals("include") && !value)
      ) excluded = true;
    }
    return uncertain ? -1 : excluded ? 0 : 1;
  }

  List<Field> fields(
    GraphQLObjectType type,
    SelectionSet selection,
    int depth,
    Set<String> visited
  ) {
    bound(depth);
    List<Field> fields = new ArrayList<>();
    if (selection == null) return fields;
    for (Selection<?> item : selection.getSelections()) {
      bound(depth);
      if (item instanceof Field field) {
        int include = included(field);
        if (include < 0) add(unknown, "$/data", "variable-or-custom-directives-not-evaluated");
        else if (include == 1) fields.add(field);
        continue;
      }
      SelectionSet nested;
      String condition;
      List<Directive> directives;
      if (item instanceof InlineFragment inline) {
        nested = inline.getSelectionSet();
        condition =
          inline.getTypeCondition() == null ? type.getName() : inline.getTypeCondition().getName();
        directives = inline.getDirectives();
      } else if (item instanceof FragmentSpread spread) {
        int include = included(spread.getDirectives());
        if (include < 0) {
          add(unknown, "$/data", "variable-or-custom-fragment-directives-not-evaluated");
          continue;
        }
        if (include == 0 || !visited.add(spread.getName())) continue;
        FragmentDefinition fragment = fragments.get(spread.getName());
        if (fragment == null) {
          add(unknown, "$/data", "fragment-definition-unresolved");
          continue;
        }
        nested = fragment.getSelectionSet();
        condition = fragment.getTypeCondition().getName();
        directives = fragment.getDirectives();
      } else {
        add(unknown, "$/data", "unknown-selection");
        continue;
      }
      int include = included(directives);
      if (include < 0) {
        add(unknown, "$/data", "variable-or-custom-fragment-directives-not-evaluated");
        continue;
      }
      if (include == 0) continue;
      GraphQLType target = schema.getType(condition);
      boolean matches;
      if (target instanceof GraphQLObjectType object) matches = object
        .getName()
        .equals(type.getName());
      else if (target instanceof GraphQLInterfaceType face) matches = schema
        .getImplementations(face)
        .stream()
        .anyMatch(t -> t.getName().equals(type.getName()));
      else if (target instanceof GraphQLUnionType union) matches = union
        .getTypes()
        .stream()
        .anyMatch(t -> t.getName().equals(type.getName()));
      else {
        add(unknown, "$/data", "fragment-condition-not-resolved");
        continue;
      }
      if (!matches) continue;
      fields.addAll(fields(type, nested, depth + 1, visited));
    }
    return fields;
  }

  void types(GraphQLObjectType type, SelectionSet selection, int depth) {
    bound(depth);
    if (selection == null) return;
    for (Field f : fields(type, selection, depth, new HashSet<>())) {
      bound(depth);
      if (f.getName().equals("__typename")) continue;
      GraphQLFieldDefinition field = type.getFieldDefinition(f.getName());
      if (field == null) continue;
      GraphQLType output = GraphQLTypeUtil.unwrapAll(field.getType());
      if (output instanceof GraphQLObjectType o) types(o, f.getSelectionSet(), depth + 1);
      else if (output instanceof GraphQLInterfaceType || output instanceof GraphQLUnionType) add(
        unknown,
        "$/data",
        "abstract-output-not-evaluated"
      );
      else if (
        output instanceof GraphQLScalarType t &&
        !Set.of("String", "ID", "Boolean", "Int", "Float").contains(t.getName())
      ) add(unknown, "$/data", "custom-scalar-not-evaluated");
    }
  }

  void add(ArrayNode list, String path, String code) {
    Json.require(list.size() < 100, "Response issues bound100");
    list.add(Json.obj().put("path", path).put("code", code));
  }

  void bound(int depth) {
    Json.require(++work <= 10000 && depth <= 32, "Response work10000/depth32 bound");
  }

  void object(
    GraphQLObjectType type,
    SelectionSet selection,
    JsonNode value,
    String path,
    int depth
  ) {
    bound(depth);
    if (!value.isObject()) {
      add(issues, path, "object-required");
      return;
    }
    if (selection == null) {
      add(unknown, path, "selection-missing");
      return;
    }
    Map<String, List<Field>> fields = new LinkedHashMap<>();
    for (Field f : fields(type, selection, depth, new HashSet<>())) {
      bound(depth);
      fields
        .computeIfAbsent(f.getAlias() == null ? f.getName() : f.getAlias(), k -> new ArrayList<>())
        .add(f);
    }
    for (var entry : fields.entrySet()) {
      String key = entry.getKey(),
        p = path + "/" + SchemaCheck.escape(key);
      List<Field> group = entry.getValue();
      Field f = group.get(0);
      List<Selection> combined = new ArrayList<>();
      for (Field part : group)
        if (part.getSelectionSet() != null) combined.addAll(part.getSelectionSet().getSelections());
      SelectionSet merged = combined.isEmpty()
        ? null
        : SelectionSet.newSelectionSet().selections(combined).build();
      if (!value.has(key)) {
        add(errors ? unknown : issues, p, "selected-field-missing");
        continue;
      }
      if (f.getName().equals("__typename")) {
        if (!value.path(key).isTextual() || !value.path(key).asText().equals(type.getName())) add(
          issues,
          p,
          "concrete-typename-mismatch"
        );
        continue;
      }
      GraphQLFieldDefinition field = type.getFieldDefinition(f.getName());
      if (field == null) {
        add(unknown, p, "field-definition-unresolved");
        continue;
      }
      walk(field.getType(), merged, value.get(key), p, depth + 1);
    }
  }

  void abstractObject(
    GraphQLOutputType type,
    SelectionSet selection,
    JsonNode value,
    String path,
    int depth
  ) {
    bound(depth);
    if (!value.isObject()) {
      add(issues, path, "abstract-object-required");
      return;
    }
    if (selection == null) {
      add(unknown, path, "abstract-selection-missing");
      return;
    }
    List<String> keys = new ArrayList<>();
    for (Selection<?> item : selection.getSelections()) {
      bound(depth);
      if (
        item instanceof Field field && field.getName().equals("__typename") && included(field) == 1
      ) keys.add(field.getAlias() == null ? field.getName() : field.getAlias());
    }
    if (keys.isEmpty()) {
      add(unknown, path, "direct-selected-typename-required-for-conditional-shape");
      return;
    }
    String name = null;
    for (String key : new LinkedHashSet<>(keys)) {
      JsonNode typename = value.get(key);
      if (typename == null) {
        add(
          errors ? unknown : issues,
          path + "/" + SchemaCheck.escape(key),
          "selected-typename-missing"
        );
        return;
      }
      if (!typename.isTextual()) {
        add(issues, path + "/" + SchemaCheck.escape(key), "typename-string-required");
        return;
      }
      if (name != null && !name.equals(typename.asText())) {
        add(issues, path, "selected-typename-aliases-disagree");
        return;
      }
      name = typename.asText();
    }
    GraphQLType concrete = schema.getType(name);
    boolean member =
      concrete instanceof GraphQLObjectType &&
      (type instanceof GraphQLInterfaceType face
        ? schema
            .getImplementations(face)
            .stream()
            .anyMatch(t -> t == concrete)
        : ((GraphQLUnionType) type)
            .getTypes()
            .stream()
            .anyMatch(t -> t == concrete));
    if (!member) {
      add(issues, path, "typename-not-possible-local-schema-type");
      return;
    }
    add(
      unknown,
      path,
      "shape-conditional-on-response-asserted-typename;runtime-resolution-not-proven"
    );
    GraphQLObjectType object = (GraphQLObjectType) concrete;
    types(object, selection, depth + 1);
    object(object, selection, value, path, depth + 1);
  }

  void walk(
    GraphQLOutputType type,
    SelectionSet selection,
    JsonNode value,
    String path,
    int depth
  ) {
    bound(depth);
    if (type instanceof GraphQLNonNull n) {
      if (value.isNull()) {
        add(errors ? unknown : issues, path, "nonnull-null");
        return;
      }
      walk((GraphQLOutputType) n.getWrappedType(), selection, value, path, depth + 1);
      return;
    }
    if (value.isNull()) return;
    if (type instanceof GraphQLList l) {
      if (!value.isArray()) {
        add(issues, path, "list-required");
        return;
      }
      for (int i = 0; i < value.size(); i++) walk(
        (GraphQLOutputType) l.getWrappedType(),
        selection,
        value.get(i),
        path + "/" + i,
        depth + 1
      );
      return;
    }
    if (type instanceof GraphQLObjectType o) {
      object(o, selection, value, path, depth + 1);
      return;
    }
    if (type instanceof GraphQLInterfaceType || type instanceof GraphQLUnionType) {
      abstractObject(type, selection, value, path, depth + 1);
      return;
    }
    if (type instanceof GraphQLEnumType e) {
      if (!value.isTextual() || e.getValue(value.asText()) == null) add(issues, path, "enum-value");
      return;
    }
    String scalar = ((GraphQLNamedType) type).getName();
    boolean valid;
    switch (scalar) {
      case "Int" -> valid = value.isIntegralNumber() && value.canConvertToInt();
      case "Float" -> valid = value.isNumber() && Double.isFinite(value.doubleValue());
      case "Boolean" -> valid = value.isBoolean();
      case "String", "ID" -> valid = value.isTextual();
      default -> {
        add(unknown, path, "custom-scalar-not-evaluated");
        return;
      }
    }
    if (!valid) add(issues, path, "builtin-output-scalar-type-or-range");
  }
}
