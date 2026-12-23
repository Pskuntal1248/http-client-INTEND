package com.intend.runtime;

import com.fasterxml.jackson.databind.node.*;
import graphql.language.*;
import graphql.parser.*;
import graphql.schema.idl.*;
import java.io.*;
import java.util.*;

/** SDL syntax/documentation inspection only. No introspection, resolver execution or remote imports. */
final class GraphqlSchema {

  static final ParserOptions OPTIONS = ParserOptions.newParserOptions()
    .maxCharacters(1024 * 1024)
    .maxTokens(100_000)
    .maxWhitespaceTokens(100_000)
    .maxRuleDepth(100)
    .captureLineComments(false)
    .redactTokenParserErrorMessages(true)
    .build();

  static ObjectNode inspect(String text) {
    Json.require(
      !text.isBlank() &&
        text.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 1024 * 1024,
      "Schema must be nonempty SDL within 1 MB"
    );
    Document document;
    try {
      new SchemaParser().parse(new StringReader(text), OPTIONS);
      document = Parser.parse(
        ParserEnvironment.newParserEnvironment().document(text).parserOptions(OPTIONS).build()
      );
    } catch (Exception bad) {
      throw new IllegalArgumentException(
        "Schema SDL is invalid or exceeds parser limits. No network or introspection was performed."
      );
    }
    Json.require(document.getDefinitions().size() <= 2000, "Schema exceeds 2,000 definitions");
    ArrayNode types = Json.arr();
    int count = 0;
    for (Definition<?> definition : document.getDefinitions()) {
      if (!(definition instanceof SDLNamedDefinition<?> named)) continue;
      ObjectNode type = Json.obj()
        .put("name", named.getName())
        .put("kind", definition.getClass().getSimpleName().replace("Definition", ""))
        .put("description", description(definition));
      ArrayNode fields = Json.arr();
      List<?> members =
        definition instanceof ObjectTypeDefinition d
          ? d.getFieldDefinitions()
          : definition instanceof InterfaceTypeDefinition d
            ? d.getFieldDefinitions()
            : definition instanceof InputObjectTypeDefinition d
              ? d.getInputValueDefinitions()
              : definition instanceof EnumTypeDefinition d
                ? d.getEnumValueDefinitions()
                : definition instanceof UnionTypeDefinition d
                  ? d.getMemberTypes()
                  : List.of();
      for (Object item : members) {
        Node<?> member = (Node<?>) item;
        Json.require(++count <= 10000, "Schema exceeds 10,000 fields/members");
        fields.add(
          Json.obj()
            .put("name", member instanceof NamedNode<?> n ? n.getName() : "")
            .put("signature", AstPrinter.printAstCompact(member))
            .put("description", description(member))
        );
      }
      type.set("fields", fields);
      types.add(type);
    }
    Json.require(!types.isEmpty(), "No named SDL definitions found");
    return Json.obj()
      .put(
        "message",
        "Local SDL syntax/documentation only. Type references and server behavior are not validated. No introspection or network."
      )
      .put("count", types.size())
      .set("types", types);
  }

  static ObjectNode validate(String text) {
    Json.require(
      text.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 256 * 1024,
      "Semantic validation is limited to 256 KB SDL"
    );
    ObjectNode docs = inspect(text);
    Json.require(
      docs.path("count").asInt() <= 500,
      "Semantic validation is limited to 500 definitions"
    );
    int fields = 0;
    for (var type : docs.path("types")) fields += type.path("fields").size();
    Json.require(fields <= 2500, "Semantic validation is limited to 2,500 fields/members");
    try {
      TypeDefinitionRegistry registry = new SchemaParser().parse(new StringReader(text), OPTIONS);
      new SchemaGenerator().makeExecutableSchema(
        SchemaGenerator.Options.defaultOptions().captureAstDefinitions(false),
        registry,
        RuntimeWiring.MOCKED_WIRING
      );
      return Json.obj()
        .put("valid", true)
        .put(
          "message",
          "Local schema structure passed graphql-java checks. No query, resolver, introspection or network executed. Custom scalar behavior and server compatibility are not tested."
        );
    } catch (graphql.schema.idl.errors.SchemaProblem invalid) {
      ArrayNode errors = Json.arr();
      for (var error : invalid.getErrors().stream().limit(10).toList()) {
        String message = error.getMessage();
        errors.add(message.length() > 500 ? message.substring(0, 500) + "..." : message);
      }
      ObjectNode result = Json.obj()
        .put("valid", false)
        .put("message", "Local schema structure has problems. No query or network executed.")
        .put("totalErrors", invalid.getErrors().size());
      result.set("errors", errors);
      return result;
    }
  }

  static String description(Object n) {
    String value =
      n instanceof DescribedNode<?> d && d.getDescription() != null
        ? d.getDescription().getContent()
        : "";
    return value.length() > 4000 ? value.substring(0, 4000) + "..." : value;
  }
}
