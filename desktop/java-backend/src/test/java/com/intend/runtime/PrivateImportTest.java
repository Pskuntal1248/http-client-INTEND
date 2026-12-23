package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class PrivateImportTest {

  @TempDir
  Path temp;

  Engine engine;
  HttpServer server;
  String url;
  AtomicInteger calls = new AtomicInteger();
  volatile String authorization, key;

  @BeforeEach
  void setup() throws Exception {
    engine = new Engine(new Store(temp));
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext("/data", x -> {
      calls.incrementAndGet();
      authorization = x.getRequestHeaders().getFirst("Authorization");
      key = x.getRequestHeaders().getFirst("X-Private-Key");
      assertNull(x.getRequestHeaders().getFirst("Cookie"));
      byte[] b = "{\"private\":true}".getBytes();
      x.sendResponseHeaders(200, b.length);
      x.getResponseBody().write(b);
      x.close();
    });
    server.createContext("/redirect", x -> {
      calls.incrementAndGet();
      x.getResponseHeaders().add("Location", "/data");
      x.sendResponseHeaders(302, -1);
      x.close();
    });
    server.start();
    url = "http://127.0.0.1:" + server.getAddress().getPort();
    engine.privateImport.setCredential("TEST_ONLY");
  }

  @AfterEach
  void close() {
    engine.close();
    server.stop(0);
  }

  ObjectNode source(String kind) {
    return Json.obj()
      .put("url", url + "/data")
      .put("kind", kind)
      .put("username", kind.equals("basic") ? "fixture" : "")
      .put("header", kind.equals("apiKey") ? "X-Private-Key" : "");
  }

  @Test
  void reviewedExactSingleUseBearerBasicApiKeyAndNoAuth() throws Exception {
    for (String kind : new String[] { "bearer", "basic", "apiKey", "none" }) {
      var s = source(kind);
      var r = engine.privateImport.prepare(s);
      assertFalse(r.toString().contains("TEST_ONLY"));
      int before = calls.get();
      var download = engine.privateImport.consume(Json.text(r, "ticket"), s);
      assertEquals(before, calls.get());
      assertTrue(Json.text(download.fetch(), "text").contains("private"));
      assertEquals(before + 1, calls.get());
      if (kind.equals("bearer")) assertEquals("Bearer TEST_ONLY", authorization);
      if (kind.equals("basic")) assertEquals("Basic Zml4dHVyZTpURVNUX09OTFk=", authorization);
      if (kind.equals("apiKey")) {
        assertNull(authorization);
        assertEquals("TEST_ONLY", key);
      }
      if (kind.equals("none")) {
        assertNull(authorization);
        assertNull(key);
      }
      assertThrows(Exception.class, () -> engine.privateImport.consume(Json.text(r, "ticket"), s));
    }
  }

  @Test
  void changedCredentialUrlExpiryDeclineAndSessionClearRefuseBeforeNetwork() throws Exception {
    var s = source("bearer");
    var r = engine.privateImport.prepare(s);
    engine.privateImport.setCredential("CHANGED");
    String first = Json.text(r, "ticket");
    assertThrows(Exception.class, () -> engine.privateImport.consume(first, s));
    r = engine.privateImport.prepare(s);
    String second = Json.text(r, "ticket");
    assertThrows(Exception.class, () ->
      engine.privateImport.consume(second, s.deepCopy().put("url", url + "/elsewhere"))
    );
    r = engine.privateImport.prepare(s);
    engine.privateImport.expires = 0;
    String expired = Json.text(r, "ticket");
    assertThrows(Exception.class, () -> engine.privateImport.consume(expired, s));
    r = engine.privateImport.prepare(s);
    String decline = Json.text(r, "ticket");
    engine.privateImport.decline();
    assertThrows(Exception.class, () -> engine.privateImport.consume(decline, s));
    r = engine.privateImport.prepare(s);
    String cleared = Json.text(r, "ticket");
    engine.clear();
    assertThrows(Exception.class, () -> engine.privateImport.consume(cleared, s));
    assertEquals(0, calls.get());
  }

  @Test
  void redirectsAndRoutingHeadersRemoteHttpCredentialsInUrlRefused() throws Exception {
    var s = source("bearer").put("url", url + "/redirect");
    var r = engine.privateImport.prepare(s);
    var d = engine.privateImport.consume(Json.text(r, "ticket"), s);
    assertThrows(Exception.class, d::fetch);
    assertEquals(1, calls.get());
    assertThrows(Exception.class, () ->
      engine.privateImport.prepare(source("apiKey").put("header", "Host"))
    );
    assertThrows(Exception.class, () ->
      engine.privateImport.prepare(source("bearer").put("url", "http://example.com/private"))
    );
    assertThrows(Exception.class, () ->
      engine.privateImport.prepare(
        source("bearer").put("url", "https://user:secret@example.com/private")
      )
    );
    assertThrows(Exception.class, () -> engine.privateImport.setCredential("bad\r\nheader"));
  }

  @Test
  void credentialsExcludedFromSnapshotsAndErrorsDoNotEchoThem() throws Exception {
    engine.privateImport.setCredential("private-import-value-雪");
    assertFalse(engine.secrets.toString().contains("private-import-value"));
    var saved = EncryptedSecrets.save(
      engine.store,
      engine.secrets,
      "fixture-encryption-passphrase"
    );
    assertEquals(0, saved.path("count").asInt());
    var s = source("bearer");
    var r = engine.privateImport.prepare(s);
    var d = engine.privateImport.consume(Json.text(r, "ticket"), s);
    Exception error = assertThrows(Exception.class, d::fetch);
    assertFalse(error.getMessage().contains("private-import-value"));
    assertEquals(0, calls.get());
  }

  @Test
  void runtimeBlocksProjectUpdateAndNewReviewWhileDownloadActive() throws Exception {
    try (var rt = new Runtime(temp.resolve("runtime"))) {
      var loaded = rt.dispatch("load_workspace", Json.obj(), null);
      String token = Json.text(loaded, "sessionToken");
      var f = Runtime.class.getDeclaredField("engine");
      f.setAccessible(true);
      Engine runtimeEngine = (Engine) f.get(rt);
      runtimeEngine.privateImport.busy.set(true);
      assertFalse(rt.idle(token));
      assertThrows(Exception.class, () -> rt.dispatch("load_workspace", Json.obj(), null));
      assertThrows(Exception.class, () -> rt.dispatch("begin_update", Json.obj(), token));
      assertThrows(Exception.class, () ->
        rt.dispatch("private_import_prepare", Json.obj().set("source", source("none")), token)
      );
      runtimeEngine.privateImport.busy.set(false);
      assertThrows(Exception.class, () -> rt.dispatch("private_import_fetch", Json.obj(), "stale"));
    }
  }
}
