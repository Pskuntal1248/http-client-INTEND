package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class CliCollectionTest {

  @TempDir
  Path temp;

  static class Approval extends OutputStream {

    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
    PipedOutputStream input;
    boolean approve;

    Approval(PipedOutputStream i, boolean a) {
      input = i;
      approve = a;
    }

    public void write(int b) throws IOException {
      buffer.write(b);
      String s = buffer.toString(StandardCharsets.UTF_8);
      if (b == 10 && s.contains("Type APPROVE ")) {
        String token = s.substring(s.lastIndexOf("Type APPROVE ") + 5).split(" on stdin")[0];
        input.write(((approve ? token : "cancel") + "\n").getBytes(StandardCharsets.UTF_8));
        input.flush();
        buffer.reset();
      }
    }
  }

  @Test
  void exactApprovalReportsFailuresSkipsAndJunitWithoutPrivateOutput() throws Exception {
    var f = new RuntimeTest();
    f.temp = temp;
    f.setup();
    try {
      ObjectNode w = Json.empty();
      var a = f.req("/ok").put("name", "PRIVATE_NAME");
      var b = f.req("/echo").put("id", "second");
      ((ArrayNode) b.path("assertions")).add(
        Json.obj().put("target", "status").put("operator", "equals").put("expected", "500")
      );
      var c = f.req("/ok").put("id", "third");
      ((ArrayNode) w.path("requests")).add(a).add(b).add(c);
      new Store(temp).save(w);
      try (
        var rt = new Runtime(temp);
        var source = new PipedInputStream();
        var pipe = new PipedOutputStream(source)
      ) {
        var out = new ByteArrayOutputStream();
        int status = Cli.run(
          rt,
          new String[] { "cli", "collection-run", "--collection", "Tests" },
          source,
          new PrintStream(out),
          new PrintStream(new Approval(pipe, true))
        );
        assertEquals(2, status);
        var report = Json.parse(out.toString());
        assertEquals(1, report.path("passed").asInt());
        assertEquals(1, report.path("failed").asInt());
        assertEquals(1, report.path("skipped").asInt());
        assertFalse(out.toString().contains("PRIVATE_NAME"));
        String xml = CliCollection.junit(report);
        assertTrue(xml.contains("<failure"));
        assertTrue(xml.contains("<skipped"));
      }
    } finally {
      f.cleanup();
    }
  }

  @Test
  void cancelAndUnsupportedLateRequestProduceNoTraffic() throws Exception {
    var f = new RuntimeTest();
    f.temp = temp;
    f.setup();
    java.util.concurrent.atomic.AtomicInteger hits =
      new java.util.concurrent.atomic.AtomicInteger();
    f.server.createContext("/count", e -> {
      hits.incrementAndGet();
      e.sendResponseHeaders(200, -1);
      e.close();
    });
    try {
      var w = Json.empty();
      ((ArrayNode) w.path("requests")).add(f.req("/count"));
      new Store(temp).save(w);
      try (
        var rt = new Runtime(temp);
        var source = new PipedInputStream();
        var pipe = new PipedOutputStream(source)
      ) {
        assertEquals(
          3,
          Cli.run(
            rt,
            new String[] { "cli", "collection-run", "--collection", "Tests" },
            source,
            new PrintStream(new ByteArrayOutputStream()),
            new PrintStream(new Approval(pipe, false))
          )
        );
      }
      assertEquals(0, hits.get());
      ((ArrayNode) w.path("requests")).add(
        f.req("/count").put("id", "unsupported").put("useSessionCookies", true)
      );
      new Store(temp).save(w);
      try (var rt = new Runtime(temp)) {
        assertThrows(Exception.class, () ->
          Cli.run(
            rt,
            new String[] { "cli", "collection-run", "--collection", "Tests" },
            new ByteArrayInputStream(new byte[0]),
            System.out,
            System.err
          )
        );
      }
      assertEquals(0, hits.get());
    } finally {
      f.cleanup();
    }
  }
}
