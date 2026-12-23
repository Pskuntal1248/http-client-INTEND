package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class DigestAuthTest {

  @TempDir
  Path temp;

  @Test
  void publishedMd5VectorAndQuotedParsing() throws Exception {
    String h = DigestAuth.authorization(
      "Digest realm=\"testrealm@host.com\", qop=\"auth,auth-int\", nonce=\"dcd98b7102dd2f0e8b11d0f600bfb0c093\", opaque=\"5ccc069c403ebaf9f0171e9517f40e41\"",
      "GET",
      URI.create("http://localhost/dir/index.html"),
      "Mufasa",
      "Circle Of Life",
      "0a4f113b"
    );
    assertTrue(h.contains("response=\"6629fae49393a05397450978507c4ef1\""));
    assertEquals("a,b\"c", DigestAuth.parse("Digest realm=\"a,b\\\"c\",nonce=x").get("realm"));
  }

  @Test
  void rejectsAmbiguousOrUnsupportedChallenges() {
    for (String h : new String[] {
      "Digest realm=x,realm=y,nonce=z",
      "Digest realm=x,nonce=z,qop=auth-int",
      "Digest realm=x,nonce=z,algorithm=unknown",
      "Digest realm=x,nonce=z,userhash=true",
      "Digest realm=\"broken",
      "Basic abc",
    })
      assertThrows(Exception.class, () ->
        DigestAuth.authorization(h, "GET", URI.create("http://localhost/"), "u", "p", "c")
      );
  }

  @Test
  void allAlgorithmsAndSessionVariantsHaveBoundedHeader() throws Exception {
    for (String a : new String[] {
      "MD5",
      "MD5-sess",
      "SHA-256",
      "SHA-256-sess",
      "SHA-512-256",
      "SHA-512-256-sess",
    }) {
      String h = DigestAuth.authorization(
        "Digest realm=x,nonce=z,qop=auth,algorithm=" + a,
        "POST",
        URI.create("http://localhost/a?q=%E9%9B%AA"),
        "u",
        "p",
        "c"
      );
      assertTrue(h.contains("uri=\"/a?q=%E9%9B%AA\""));
      assertTrue(h.contains("nc=00000001"));
    }
  }
}
