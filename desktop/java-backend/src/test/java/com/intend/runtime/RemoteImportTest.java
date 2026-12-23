package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.*;
import java.net.*;
import org.junit.jupiter.api.*;

class RemoteImportTest {

  @Test
  void requiresApprovalAndBlocksRemoteHttp() throws Exception {
    assertThrows(Exception.class, () -> RemoteImport.fetch("https://example.com", false));
    assertThrows(Exception.class, () -> RemoteImport.fetch("http://example.com", true));
    assertThrows(Exception.class, () ->
      RemoteImport.fetch("https://user:password@example.com", true)
    );
  }

  @Test
  void fetchesOnceWithoutAuthOrRedirects() throws Exception {
    HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    s.createContext("/collection", e -> {
      assertNull(e.getRequestHeaders().getFirst("Authorization"));
      assertNull(e.getRequestHeaders().getFirst("Cookie"));
      byte[] b = "{\"data\":1}".getBytes();
      e.sendResponseHeaders(200, b.length);
      e.getResponseBody().write(b);
      e.close();
    });
    s.createContext("/redirect", e -> {
      e.getResponseHeaders().add("Location", "/collection");
      e.sendResponseHeaders(302, -1);
      e.close();
    });
    s.start();
    try {
      String base = "http://127.0.0.1:" + s.getAddress().getPort();
      assertTrue(
        Json.text(RemoteImport.fetch(base + "/collection", true), "text").contains("data")
      );
      assertThrows(Exception.class, () -> RemoteImport.fetch(base + "/redirect", true));
    } finally {
      s.stop(0);
    }
  }
}
