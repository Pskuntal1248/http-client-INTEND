package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class XmlDescendantTextTest {

  @Test
  void descendantTextDocumentOrderAndParentRelativeIndex() throws Exception {
    String xml =
      "<r>head<x>one<![CDATA[two]]><b>nested</b>three<!--cut-->four</x><x>last</x>tail</r>";
    assertEquals(
      "[ \"head\", \"onetwo\", \"nested\", \"three\", \"four\", \"last\", \"tail\" ]",
      ResponseQuery.inspect(xml, "xpath", "//text()").path("output").asText()
    );
    assertEquals(
      "[ \"head\", \"onetwo\", \"nested\", \"last\" ]",
      ResponseQuery.inspect(xml, "xpath", "//text()[1]").path("output").asText()
    );
    assertEquals(
      "[ \"three\", \"tail\" ]",
      ResponseQuery.inspect(xml, "xpath", "//text()[2]").path("output").asText()
    );
  }

  @Test
  void overlappingAncestorsDeduplicateAndInvalidQueriesRefuse() throws Exception {
    assertEquals(
      1,
      ResponseQuery.inspect("<r><x><x>value</x></x></r>", "xpath", "//x//text()")
        .path("count")
        .asInt()
    );
    for (String q : new String[] {
      "//text()[0]",
      "//text()[-1]",
      "//text()[1000000]",
      "//text()[1]/x",
      "//text()[last()]",
      "//text()[1][2]",
    })
      assertThrows(Exception.class, () -> ResponseQuery.inspect("<r/>", "xpath", q));
    assertThrows(Exception.class, () ->
      ResponseQuery.inspect("<r>" + "x<!-- -->".repeat(1001) + "</r>", "xpath", "//text()")
    );
  }
}
