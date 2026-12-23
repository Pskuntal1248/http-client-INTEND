package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.util.*;
import org.junit.jupiter.api.*;

class MultipartTest {

  @Test
  void exactOrderedFieldsAndBinaryFile() throws Exception {
    var r = Json.obj().put("id", "r").put("bodyMode", "multipart");
    r.set(
      "form",
      Json.arr()
        .add(Json.pair("name", "雪"))
        .add(Json.pair("name", "two"))
        .add(Json.pair("password", "ignored").put("secret", true))
        .add(Json.pair("skip", "no").put("enabled", false))
    );
    r.set(
      "upload",
      Json.obj()
        .put("name", "sample.bin")
        .put("fieldName", "attachment")
        .put("mime", "application/octet-stream")
        .put("data", "AAH/")
    );
    byte[] result = Multipart.encode(
      r,
      "RAW_NOT_SENT",
      Map.of("request:r:form:password", "private-fixture"),
      Map.of(),
      "fixture-boundary"
    );
    String text = new String(result, StandardCharsets.ISO_8859_1);
    assertTrue(text.indexOf("name=\"name\"") < text.indexOf("two"));
    assertTrue(text.contains("name=\"attachment\"; filename=\"sample.bin\""));
    assertTrue(text.contains("private-fixture"));
    assertFalse(text.contains("RAW_NOT_SENT"));
    assertFalse(text.contains("ignored"));
    assertFalse(text.contains("name=\"skip\""));
    assertTrue(text.endsWith("--fixture-boundary--\r\n"));
    assertTrue(text.contains("\u0000\u0001\u00ff"));
  }

  @Test
  void noHeaderInjectionOrMissingSecret() throws Exception {
    var r = Json.obj().put("id", "r").put("bodyMode", "multipart");
    var rows = Json.arr().add(Json.pair("bad\r\nheader", "x"));
    r.set("form", rows);
    assertThrows(Exception.class, () -> Multipart.encode(r, "", Map.of(), Map.of(), "b"));
    rows.removeAll().add(Json.pair("password", "x"));
    assertThrows(Exception.class, () -> Multipart.encode(r, "", Map.of(), Map.of(), "b"));
  }
}
