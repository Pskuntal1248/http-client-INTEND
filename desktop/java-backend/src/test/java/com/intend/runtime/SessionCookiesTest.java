package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.net.*;
import org.junit.jupiter.api.*;

class SessionCookiesTest {

  @Test
  void strictOriginPortPathSecureAndAtomicImport() {
    var jar = new SessionCookies();
    var u = URI.create("https://example.com:8443/a/item");
    jar.importResponse(
      u,
      Json.arr().add(
        Json.pair("Set-Cookie", "sid=private; Path=/a; Secure; HttpOnly; SameSite=Strict")
      )
    );
    assertEquals("sid=private", jar.header(u));
    assertEquals("", jar.header(URI.create("https://example.com/a/item")));
    assertEquals("", jar.header(URI.create("https://example.com:8443/another")));
    assertEquals("", jar.header(URI.create("http://example.com:8443/a/item")));
    assertFalse(jar.summary().toString().contains("private"));
    assertThrows(Exception.class, () ->
      jar.importResponse(
        u,
        Json.arr()
          .add(Json.pair("set-cookie", "ok=1"))
          .add(Json.pair("set-cookie", "bad=2; Domain=example.com"))
      )
    );
    assertEquals(1, jar.summary().path("count").asInt());
    jar.importResponse(u, Json.arr().add(Json.pair("set-cookie", "sid=gone; Path=/a; Max-Age=0")));
    assertEquals("", jar.header(u));
    assertThrows(Exception.class, () ->
      jar.importResponse(
        URI.create("http://localhost/"),
        Json.arr().add(Json.pair("set-cookie", "__Host-id=x; Secure; Path=/"))
      )
    );
    jar.clear();
    assertEquals(0, jar.summary().path("count").asInt());
  }
}
