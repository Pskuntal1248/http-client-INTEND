package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class XmlPathQueryTest {

  String xml =
    "<root><group><item id='a'>A</item><item id='b'>B</item></group><group><item id='a'>C</item><item id='c'>D</item></group></root>";

  String query(String q) throws Exception {
    return ResponseQuery.inspect(xml, "xpath", q).path("output").asText();
  }

  @Test
  void descendantsExactAttributesPositionsAndOrder() throws Exception {
    assertEquals("[ \"A\", \"C\" ]", query("//item[@id='a']"));
    assertEquals("[ \"A\", \"C\" ]", query("//item[1]"));
    assertEquals("[ \"b\", \"c\" ]", query("/root/group/item[2]/@id"));
    assertEquals("[ \"A\", \"B\", \"C\", \"D\" ]", query("//*//item"));
    assertEquals("[ ]", query("//missing"));
    assertEquals("[ ]", query("/root/group/item/@id[2]"));
  }

  @Test
  void predicateLiteralSlashEmptyAndNoExpansion() throws Exception {
    String x = "<r><x id='a/b'>one</x><x id=''>two</x><x>three</x></r>";
    assertTrue(
      ResponseQuery.inspect(x, "xpath", "//x[@id='a/b']").path("output").asText().contains("one")
    );
    assertTrue(
      ResponseQuery.inspect(x, "xpath", "//x[@id='']").path("output").asText().contains("two")
    );
    for (String q : new String[] {
      "//x[contains(@id,'a')]",
      "//x[@id='a' or @id='b']",
      "//x/..",
      "//@id",
      "//x[0]",
      "//p:x",
      "//x[@id='a'][1]",
    })
      assertThrows(Exception.class, () -> query(q));
  }

  @Test
  void boundsAndXxeRejectWithoutPartialResult() throws Exception {
    assertThrows(Exception.class, () ->
      ResponseQuery.inspect("<r>" + "<x/>".repeat(1001) + "</r>", "xpath", "//x")
    );
    assertThrows(Exception.class, () ->
      ResponseQuery.inspect("<x>".repeat(130) + "</x>".repeat(130), "xpath", "//x")
    );
    assertThrows(Exception.class, () ->
      ResponseQuery.inspect(
        "<!DOCTYPE r [<!ENTITY e SYSTEM 'file:///etc/passwd'>]><r>&e;</r>",
        "xpath",
        "/r"
      )
    );
    assertThrows(Exception.class, () -> query("/x".repeat(33)));
    assertThrows(Exception.class, () ->
      ResponseQuery.inspect("<r xmlns=\"urn:private\"><x/></r>", "xpath", "//x")
    );
  }
}
