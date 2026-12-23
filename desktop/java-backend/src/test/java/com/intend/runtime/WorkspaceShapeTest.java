package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class WorkspaceShapeTest {

  @TempDir
  Path temp;

  ObjectNode workspace() {
    ObjectNode w = Json.empty(),
      r = Json.obj()
        .put("id", "request")
        .put("name", "Test")
        .put("collection", "Tests")
        .put("protocol", "http")
        .put("method", "GET")
        .put("url", "http://localhost")
        .put("body", "")
        .put("variables", "{}")
        .put("notes", "");
    for (String k : new String[] { "params", "headers", "assertions", "captures" })
      r.set(k, Json.arr());
    r.set("auth", Json.obj().put("kind", "none").put("username", "").put("secret", ""));
    ((ArrayNode) w.path("requests")).add(r);
    return w;
  }

  @Test
  void malformedOptionalFieldsRejectOnDiskLoad() throws Exception {
    for (String patch : new String[] {
      "{\"notes\":{\"bad\":true}}",
      "{\"operationName\":7}",
      "{\"upload\":[]}",
      "{\"upload\":{\"name\":\"file\",\"mime\":\"text/plain\",\"data\":\"AA==\",\"extra\":true}}",
      "{\"headers\":[{\"key\":\"x\",\"value\":\"y\",\"enabled\":true,\"secret\":\"false\"}]}",
    }) {
      ObjectNode w = workspace();
      ((ObjectNode) w.path("requests").get(0)).setAll((ObjectNode) Json.parse(patch));
      String raw = w.toString();
      Files.writeString(temp.resolve("workspace-v3.json"), raw);
      assertThrows(IllegalArgumentException.class, () -> new Store(temp).load(), patch);
      assertEquals(raw, Files.readString(temp.resolve("workspace-v3.json")));
    }
  }

  @Test
  void missingLegacyNotesDefaultInMemoryWithoutRewritingDisk() throws Exception {
    ObjectNode w = workspace();
    ((ObjectNode) w.path("requests").get(0)).remove("notes");
    String raw = w.toString();
    Files.writeString(temp.resolve("workspace-v3.json"), raw);
    assertEquals("", new Store(temp).load().at("/requests/0/notes").asText());
    assertEquals(raw, Files.readString(temp.resolve("workspace-v3.json")));
  }

  @Test
  void validOptionalFieldsAndOmittedLegacySecretFlagStillLoad() throws Exception {
    ObjectNode w = workspace(),
      r = (ObjectNode) w.path("requests").get(0);
    r.put("operationName", "Operation");
    r.set("upload", Json.obj().put("name", "file").put("mime", "text/plain").put("data", "AA=="));
    ((ArrayNode) r.path("headers")).add(
      Json.obj().put("key", "x").put("value", "y").put("enabled", true)
    );
    Files.writeString(temp.resolve("workspace-v3.json"), w.toString());
    assertEquals(w, new Store(temp).load());
  }
}
