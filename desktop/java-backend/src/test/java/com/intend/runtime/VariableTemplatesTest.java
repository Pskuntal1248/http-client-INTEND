package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.*;

class VariableTemplatesTest {

  @Test
  void stringValuesAreSafeKeysAndTypesUnchanged() throws Exception {
    var source = Json.parse(
      "{\"{{NAME}}\":\"{{VALUE}}\",\"nested\":[1,true,null,{\"id\":\"prefix-{{NAME}}\"}]}"
    );
    var result = VariableTemplates.expand(
      source,
      Map.of("NAME", "literal", "VALUE", "\"},\"injected\":true,\"x\":\"\n\\")
    );
    assertEquals(2, result.size());
    assertTrue(result.has("{{NAME}}"));
    assertEquals("\"},\"injected\":true,\"x\":\"\n\\", result.path("{{NAME}}").asText());
    assertFalse(result.has("injected"));
    assertTrue(result.at("/nested/0").isInt());
    assertTrue(result.at("/nested/1").asBoolean());
    assertTrue(result.at("/nested/2").isNull());
    assertEquals("prefix-literal", result.at("/nested/3/id").asText());
    assertEquals("{{VALUE}}", source.path("{{NAME}}").asText());
  }

  @Test
  void expandedValuesAreNeverReinterpreted() throws Exception {
    assertEquals(
      "{{OTHER}}",
      VariableTemplates.expand(
        Json.parse("\"{{VALUE}}\""),
        Map.of("VALUE", "{{OTHER}}", "OTHER", "unexpected")
      ).asText()
    );
    assertThrows(Exception.class, () ->
      VariableTemplates.expand(Json.parse("\"{{MISSING}}\""), Map.of())
    );
  }

  @Test
  void rejectsDepthCountAndAggregateExpansion() throws Exception {
    var array = Json.arr();
    for (int n = 0; n < 10001; n++) array.add(1);
    assertThrows(Exception.class, () -> VariableTemplates.expand(array, Map.of()));
    var deep = Json.arr();
    var child = deep;
    for (int n = 0; n < 33; n++) {
      var next = Json.arr();
      child.add(next);
      child = next;
    }
    assertThrows(Exception.class, () -> VariableTemplates.expand(deep, Map.of()));
    var large = Json.arr();
    for (int n = 0; n < 40; n++) large.add("{{VALUE}}");
    assertThrows(Exception.class, () ->
      VariableTemplates.expand(large, Map.of("VALUE", "x".repeat(65536)))
    );
  }
}
