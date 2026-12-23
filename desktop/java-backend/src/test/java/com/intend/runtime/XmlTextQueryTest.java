package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class XmlTextQueryTest {

  @Test
  void immediateTextNotDescendantAndCdataCoalescing() throws Exception {
    String x =
      "<r><x id=''>one<![CDATA[two]]><b>nested</b>three<!--omit-->four</x><x>absent</x><x id='yes'/></r>";
    assertEquals(
      "[ \"onetwo\", \"three\", \"four\" ]",
      ResponseQuery.inspect(x, "xpath", "//x[@id]/text()").path("output").asText()
    );
    assertEquals(2, ResponseQuery.inspect(x, "xpath", "//x[@id]").path("count").asInt());
    assertEquals(
      "[ \"onetwonestedthreefour\", \"\" ]",
      ResponseQuery.inspect(x, "xpath", "//x[@id]").path("output").asText()
    );
    assertEquals(
      "[ ]",
      ResponseQuery.inspect(x, "xpath", "//x[@id='missing']/text()").path("output").asText()
    );
  }

  @Test
  void whitelistBoundsAndXxeRefusal() throws Exception {
    for (String q : new String[] { "/r/text()/x", "/r/x[@id and @x]", "/r/node()" })
      assertThrows(Exception.class, () -> ResponseQuery.inspect("<r/>", "xpath", q), q);
    assertThrows(Exception.class, () ->
      ResponseQuery.inspect(
        "<!DOCTYPE r [<!ENTITY e SYSTEM 'file:///etc/private'>]><r>&e;</r>",
        "xpath",
        "/r/text()"
      )
    );
    assertThrows(Exception.class, () ->
      ResponseQuery.inspect("<r>" + "x<!-- -->".repeat(1001) + "</r>", "xpath", "/r/text()")
    );
  }
}
