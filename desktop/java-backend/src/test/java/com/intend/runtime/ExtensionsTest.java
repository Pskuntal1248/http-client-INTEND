package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.*;

class ExtensionsTest {

  @org.junit.jupiter.api.io.TempDir
  Path temp;

  static ArrayNode packs() throws Exception {
    return (ArrayNode) Json.parse(
      "[{\"id\":\"fixture\",\"name\":\"Fixture extensions\",\"tags\":[{\"name\":\"digest\",\"kind\":\"sha256\",\"input\":\"abc\"},{\"name\":\"nonce\",\"kind\":\"uuid\"}],\"authHeaders\":[{\"name\":\"X-Custom-Auth\",\"value\":\"Token {{authSecret}}\"}]}]"
    );
  }

  @Test
  void tagsAuthTypedAndNoCode() throws Exception {
    var vars = new LinkedHashMap<String, String>();
    Extensions.tags(packs(), vars);
    assertEquals(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      vars.get("plugin.fixture.digest")
    );
    assertDoesNotThrow(() -> UUID.fromString(vars.get("plugin.fixture.nonce")));
    var headers = new LinkedHashMap<String, String>();
    Extensions.auth(packs(), "fixture", "PRIVATE", vars, headers);
    assertEquals("Token PRIVATE", headers.get("x-custom-auth"));
    assertThrows(Exception.class, () ->
      Extensions.auth(packs(), "fixture", "PRIVATE", vars, headers)
    );
    assertThrows(Exception.class, () -> Extensions.tags(packs(), vars));
    for (String name : List.of("Host", "Cookie", "Proxy-Authorization")) {
      var bad = packs();
      ((ObjectNode) bad.get(0).path("authHeaders").get(0)).put("name", name);
      assertThrows(Exception.class, () -> Extensions.validate(bad));
    }
    var bad = packs();
    ((ObjectNode) bad.get(0)).put("script", "fetch('https://invalid')");
    assertThrows(Exception.class, () -> Extensions.validate(bad));
    assertThrows(Exception.class, () ->
      Extensions.auth(packs(), "fixture", "x\r\nInjected: yes", Map.of(), new HashMap<>())
    );
  }

  @Test
  void actualWireSessionSecretAndTagSnapshot() throws Exception {
    List<String> seen = new java.util.concurrent.CopyOnWriteArrayList<>();
    HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    s.createContext("/", x -> {
      seen.add(x.getRequestHeaders().getFirst("X-Custom-Auth"));
      seen.add(x.getRequestURI().toString());
      byte[] data = "{}".getBytes();
      x.sendResponseHeaders(200, data.length);
      x.getResponseBody().write(data);
      x.close();
    });
    s.start();
    try (Engine e = new Engine(new Store(temp))) {
      var r = Json.obj()
        .put("id", "ext")
        .put("name", "Extension")
        .put("collection", "Fixture")
        .put("protocol", "http")
        .put("method", "GET")
        .put("url", "http://127.0.0.1:" + s.getAddress().getPort() + "/{{plugin.fixture.digest}}")
        .put("body", "")
        .put("variables", "{}")
        .put("notes", "");
      r.set(
        "auth",
        Json.obj()
          .put("kind", "plugin")
          .put("pluginId", "fixture")
          .put("username", "")
          .put("secret", "")
      );
      for (String k : List.of("headers", "params", "assertions", "captures")) r.set(k, Json.arr());
      e.secrets.put("request:ext:auth", "PRIVATE");
      var extensions = packs();
      var run = e.run(e.start(r, Json.obj().set("values", Json.arr()), extensions));
      extensions.removeAll();
      for (int n = 0; n < 200 && run.active(); n++) Thread.sleep(10);
      assertEquals("complete", run.snapshot().path("state").asText());
      assertEquals("Token PRIVATE", seen.get(0));
      assertTrue(seen.get(1).contains("ba7816bf"));
    } finally {
      s.stop(0);
    }
  }
}
