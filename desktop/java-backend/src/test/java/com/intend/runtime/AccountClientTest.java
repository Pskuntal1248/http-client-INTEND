package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;

class AccountClientTest {

  @Test
  void noConfigurationNeverLocksLocalData() throws Exception {
    assertFalse(
      new AccountClient("http://not-loopback.invalid")
        .dispatch("account_configuration", Json.obj())
        .path("configured")
        .asBoolean()
    );
    AccountClient c = new AccountClient(null);
    assertFalse(c.dispatch("account_configuration", Json.obj()).path("configured").asBoolean());
    assertThrows(Exception.class, () ->
      c.dispatch("account_begin", Json.obj().put("provider", "google"))
    );
    Runtime r = new Runtime(Files.createTempDirectory("account-offline-"));
    try {
      assertTrue(r.dispatch("load_workspace", Json.obj(), null).has("workspace"));
    } finally {
      r.close();
    }
  }

  @Test
  void tokensStayBehindBridgeAndLogoutClearsOnFailure() throws Exception {
    HttpServer fixture = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    fixture.createContext("/", e -> {
      String path = e.getRequestURI().getPath();
      ObjectNode out = Json.obj();
      int status = 200;
      if (path.equals("/begin")) out
        .put("authorizationUrl", "https://provider.example/authorize?state=fixture")
        .put("state", "private-state")
        .put("finishSecret", "private-finish");
      else if (path.equals("/finish")) out
        .put("ready", true)
        .put("sessionToken", "private-session")
        .put("displayName", "Fixture");
      else if (path.equals("/session")) {
        assertEquals("Bearer private-session", e.getRequestHeaders().getFirst("Authorization"));
        out.put("displayName", "Fixture");
      } else if (path.equals("/logout")) status = 500;
      AccountService.reply(e, status, out);
      e.close();
    });
    fixture.start();
    try {
      AccountClient c = new AccountClient("http://127.0.0.1:" + fixture.getAddress().getPort());
      String begin = c.dispatch("account_begin", Json.obj().put("provider", "google")).toString();
      assertFalse(begin.contains("private-finish"));
      assertFalse(begin.contains("private-state"));
      String finish = c.dispatch("account_finish", Json.obj()).toString();
      assertFalse(finish.contains("private-session"));
      assertEquals(
        "Fixture",
        c.dispatch("account_status", Json.obj()).path("displayName").asText()
      );
      assertThrows(Exception.class, () -> c.dispatch("account_logout", Json.obj()));
      assertTrue(c.session.isEmpty());
      assertNull(c.attempt);
    } finally {
      fixture.stop(0);
    }
  }
}
