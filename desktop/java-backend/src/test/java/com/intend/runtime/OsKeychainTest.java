package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.*;

class OsKeychainTest {

  static ObjectNode request() {
    return Json.obj()
      .put("id", "fixture")
      .put("name", "Fixture")
      .put("collection", "Fixture")
      .put("protocol", "http")
      .put("method", "GET")
      .put("url", "https://example.invalid/api")
      .put("body", "")
      .put("variables", "{}")
      .put("notes", "")
      .set("headers", Json.arr());
  }

  static ObjectNode full() {
    ObjectNode r = request();
    for (String k : List.of("params", "assertions", "captures")) r.set(k, Json.arr());
    r.set("auth", Json.obj().put("kind", "bearer").put("secret", "").put("username", ""));
    return r;
  }

  static class Memory implements OsKeychain.Backend {

    Map<String, String> data = new HashMap<>();

    public void put(String a, String v) {
      data.put(a, v);
    }

    public String get(String a) {
      return data.get(a);
    }

    public void delete(String a) {
      data.remove(a);
    }

    public String name() {
      return "TEST_NOT_NATIVE";
    }
  }

  @Test
  void saveLoadDeleteProjectIsolationAndNoSecretReply() throws Exception {
    Memory b = new Memory();
    Map<String, String> session = new HashMap<>();
    session.put("request:fixture:auth", "fixture-private-value");
    ObjectNode r = full();
    var answer = OsKeychain.perform(b, Path.of("/fixture/a"), session, r, "save");
    assertFalse(answer.toString().contains("fixture-private-value"));
    session.clear();
    OsKeychain.perform(b, Path.of("/fixture/a"), session, r, "load");
    assertEquals("fixture-private-value", session.get("request:fixture:auth"));
    assertThrows(Exception.class, () ->
      OsKeychain.perform(b, Path.of("/fixture/b"), session, r, "load")
    );
    OsKeychain.perform(b, Path.of("/fixture/a"), session, r, "delete");
    assertEquals("fixture-private-value", session.get("request:fixture:auth"));
    assertThrows(Exception.class, () ->
      OsKeychain.perform(b, Path.of("/fixture/a"), session, r, "load")
    );
  }

  @Test
  void destinationAuthAndMalformedEntryNeverReplaceSession() throws Exception {
    Memory b = new Memory();
    Map<String, String> s = new HashMap<>();
    s.put("request:fixture:auth", "old");
    ObjectNode r = full();
    OsKeychain.perform(b, Path.of("/a"), s, r, "save");
    s.put("request:fixture:auth", "new");
    r.put("url", "https://other.invalid/");
    assertThrows(Exception.class, () -> OsKeychain.perform(b, Path.of("/a"), s, r, "load"));
    assertEquals("new", s.get("request:fixture:auth"));
    r.put("url", "https://example.invalid/api");
    ((ObjectNode) r.path("auth")).put("username", "different");
    assertThrows(Exception.class, () -> OsKeychain.perform(b, Path.of("/a"), s, r, "load"));
    b.data.replaceAll((a, v) -> "{}");
    assertThrows(Exception.class, () -> OsKeychain.perform(b, Path.of("/a"), s, r, "load"));
    assertEquals("new", s.get("request:fixture:auth"));
  }

  @Test
  void boundsAndUnsupportedTokens() throws Exception {
    Memory b = new Memory();
    Map<String, String> s = new HashMap<>();
    ObjectNode r = full();
    assertThrows(Exception.class, () -> OsKeychain.perform(b, Path.of("/a"), s, r, "save"));
    s.put("request:fixture:auth", "x".repeat(2401));
    assertThrows(Exception.class, () -> OsKeychain.perform(b, Path.of("/a"), s, r, "save"));
    ((ObjectNode) r.path("auth")).put("kind", "oauth2");
    assertThrows(Exception.class, () -> OsKeychain.perform(b, Path.of("/a"), s, r, "load"));
  }

  @Test
  void templatedDestinationRejectedAndApprovalResetsBusy() throws Exception {
    ObjectNode r = full().put("url", "{{BASE_URL}}/api");
    assertThrows(Exception.class, () -> OsKeychain.binding(r));
    Path p = Files.createTempDirectory("intend-keychain-gate-");
    try (Runtime rt = new Runtime(p)) {
      String token = Json.text(rt.dispatch("load_workspace", Json.obj(), null), "sessionToken");
      ObjectNode args = Json.obj().put("action", "save").put("approved", false);
      args.set("request", full());
      assertThrows(Exception.class, () -> rt.dispatch("keychain_auth", args, token));
      assertFalse(rt.secretBusy);
      rt.dispatch("set_secret", Json.obj().put("key", "test").put("value", "still-works"), token);
    }
  }

  @Test
  void loadedBindingEnforcedAtSendIncludingProxyAndEncryptedRoundtrip() throws Exception {
    Memory b = new Memory();
    Map<String, String> s = new HashMap<>();
    s.put("request:fixture:auth", "fixture-only");
    ObjectNode r = full();
    Path p = Files.createTempDirectory("intend-bound-keychain-");
    OsKeychain.perform(b, p, s, r, "save");
    OsKeychain.perform(b, p, s, r, "load");
    OsKeychain.enforce(r, s);
    Store store = new Store(p);
    EncryptedSecrets.save(store, s, "fixture-password-only");
    Map<String, String> unlocked = EncryptedSecrets.load(store, "fixture-password-only");
    r.put("url", "https://other.invalid/");
    assertThrows(Exception.class, () -> OsKeychain.enforce(r, s));
    assertThrows(Exception.class, () -> OsKeychain.enforce(r, unlocked));
    r.put("url", "https://example.invalid/api");
    r.set("proxy", Json.obj().put("host", "localhost").put("port", 8080));
    assertThrows(Exception.class, () -> OsKeychain.enforce(r, s));
    r.remove("proxy");
    ((ObjectNode) r.path("auth")).put("username", "{{USER}}");
    assertThrows(Exception.class, () -> OsKeychain.binding(r));
  }
}
