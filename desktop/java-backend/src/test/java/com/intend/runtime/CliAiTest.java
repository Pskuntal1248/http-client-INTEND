package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class CliAiTest {

  @TempDir
  Path temp;

  @Test
  void exactApprovalFingerprintBeforeOneCallAndDeclineZero() throws Exception {
    var calls = new AtomicInteger();
    var server = com.sun.net.httpserver.HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext("/v1/chat/completions", x -> {
      calls.incrementAndGet();
      var payload = Json.parse(new String(x.getRequestBody().readAllBytes()));
      assertEquals("private fixture prompt", payload.at("/messages/0/content").asText());
      byte[] bytes =
        "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":\"fixture-only\"}}]}".getBytes();
      x.getResponseHeaders().add("Content-Type", "application/json");
      x.sendResponseHeaders(200, bytes.length);
      x.getResponseBody().write(bytes);
      x.close();
    });
    server.start();
    try (var runtime = new Runtime(temp)) {
      var w = Json.empty();
      var r = new RuntimeTest()
        .req("/")
        .put("id", "a")
        .put("protocol", "ai")
        .put("url", "http://127.0.0.1:" + server.getAddress().getPort() + "/v1")
        .put("body", "private fixture prompt");
      r.set(
        "ai",
        Json.obj()
          .put("provider", "custom")
          .put("model", "fixture")
          .put("system", "")
          .put("maxOutputTokens", 100)
      );
      ((com.fasterxml.jackson.databind.node.ArrayNode) w.path("requests")).add(r);
      runtime.root.save(w);
      var out = new ByteArrayOutputStream();
      var err = new ByteArrayOutputStream();
      assertEquals(
        3,
        Cli.run(
          runtime,
          new String[] { "cli", "ai-run", "--request", "a" },
          new ByteArrayInputStream("yes\n".getBytes()),
          new PrintStream(out),
          new PrintStream(err)
        )
      );
      assertEquals(0, calls.get());
      assertEquals(0, out.size());
      assertTrue(err.toString().contains("private fixture prompt"));
      var input = new BufferedReader(new StringReader("")) {
        String approval;
        int index;

        public int read() {
          if (approval == null) approval = make() + "\n";
          return index < approval.length() ? approval.charAt(index++) : -1;
        }

        String make() {
          String text = err.toString();
          String marker = "type APPROVE ";
          int at = text.lastIndexOf(marker);
          assertTrue(at >= 0);
          assertEquals(0, calls.get());
          return "APPROVE " + text.substring(at + marker.length(), at + marker.length() + 64);
        }
      };
      err.reset();
      String token = Json.text(
        runtime.dispatch("load_workspace", Json.obj(), null),
        "sessionToken"
      );
      assertEquals(
        0,
        CliAi.run(runtime, r, token, input, new PrintStream(out), new PrintStream(err))
      );
      assertEquals(1, calls.get());
      assertTrue(out.toString().contains("fixture-only"));
      assertThrows(Exception.class, () ->
        Cli.run(
          runtime,
          new String[] { "cli", "ai-run", "--request", "a", "--allow-send" },
          InputStream.nullInputStream(),
          System.out,
          System.err
        )
      );
    } finally {
      server.stop(0);
    }
  }

  @Test
  void fingerprintBindsDestinationPayloadAndCredentialNotice() throws Exception {
    var r = Json.obj()
      .put("endpoint", "https://example.com")
      .put("provider", "custom")
      .put("credential", "hidden");
    r.set("payload", Json.obj().put("prompt", "x"));
    String hash = CliAi.fingerprint(r);
    r.put("endpoint", "https://other.com");
    assertNotEquals(hash, CliAi.fingerprint(r));
  }
}
