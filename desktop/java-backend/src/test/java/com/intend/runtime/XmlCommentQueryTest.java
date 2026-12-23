package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class XmlCommentQueryTest {

  @Test
  void terminalCommentSelectionOrderIndexAndNoExecution() throws Exception {
    String xml = "<!--before--><r><!--one--><x><!--nested--></x><!--two--></r><!--after-->";
    assertEquals(
      "[ \"before\", \"one\", \"nested\", \"two\", \"after\" ]",
      ResponseQuery.inspect(xml, "xpath", "//comment()").path("output").asText()
    );
    assertEquals(
      "[ \"before\", \"one\", \"nested\" ]",
      ResponseQuery.inspect(xml, "xpath", "//comment()[1]").path("output").asText()
    );
    assertEquals(
      "[ \"two\" ]",
      ResponseQuery.inspect(xml, "xpath", "/r/comment()[2]").path("output").asText()
    );
    assertEquals(
      "[ \"two\", \"after\" ]",
      ResponseQuery.inspect(xml, "xpath", "//comment()[2]").path("output").asText()
    );
  }

  @Test
  void dedupEmptyAndUnsupportedContinuationRefused() throws Exception {
    assertEquals(
      1,
      ResponseQuery.inspect("<r><x><x><!--data--></x></x></r>", "xpath", "//x//comment()")
        .path("count")
        .asInt()
    );
    assertEquals(0, ResponseQuery.inspect("<r/>", "xpath", "//comment()").path("count").asInt());
    for (String q : new String[] {
      "//comment()[0]",
      "//comment()/x",
      "//comment()[last()]",
      "//comment()[@x]",
      "//processing-instruction()",
    })
      assertThrows(Exception.class, () -> ResponseQuery.inspect("<r/>", "xpath", q));
    assertThrows(Exception.class, () ->
      ResponseQuery.inspect("<r>" + "<!-- -->".repeat(1001) + "</r>", "xpath", "//comment()")
    );
  }
}
