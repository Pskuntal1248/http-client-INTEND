package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class CliScenarioTest {

  @TempDir
  Path temp;

  static class Approval extends OutputStream {

    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
    PipedOutputStream pipe;
    boolean yes;
    Runnable before;

    Approval(PipedOutputStream p, boolean y, Runnable r) {
      pipe = p;
      yes = y;
      before = r;
    }

    public void write(int b) throws IOException {
      buffer.write(b);
      String s = buffer.toString(StandardCharsets.UTF_8);
      if (b == 10 && s.contains("Type APPROVE ")) {
        if (before != null) before.run();
        String token = s.substring(s.lastIndexOf("Type APPROVE ") + 5).split(" on stdin")[0];
        pipe.write(((yes ? token : "cancel") + "\n").getBytes(StandardCharsets.UTF_8));
        pipe.flush();
        buffer.reset();
      }
    }
  }

  int run(
    String[] extra,
    boolean approve,
    Runnable before,
    ByteArrayOutputStream out
  ) throws Exception {
    try (
      var rt = new Runtime(temp);
      var source = new PipedInputStream();
      var pipe = new PipedOutputStream(source)
    ) {
      String[] args = new String[extra.length + 2];
      args[0] = "cli";
      args[1] = "scenario-run";
      System.arraycopy(extra, 0, args, 2, extra.length);
      return Cli.run(
        rt,
        args,
        source,
        new PrintStream(out),
        new PrintStream(new Approval(pipe, approve, before))
      );
    }
  }

  @Test
  void savedCapturedDependencyAndPrivateReports() throws Exception {
    var f = new WorkflowRunTest();
    f.temp = temp;
    f.setup();
    try {
      var w = f.workspace("/first", "/next");
      ((ArrayNode) w.at("/requests/0/captures")).add(Json.pair("ITEM", "/id"));
      ((ArrayNode) w.at("/requests/1/params")).add(Json.pair("captured", "{{ITEM}}"));
      w.put("name", "PRIVATE_NAME");
      new Store(temp).save(w);
      WorkflowScenario.save(new Store(temp), f.plan());
      var out = new ByteArrayOutputStream();
      assertEquals(0, run(new String[] {}, true, null, out));
      assertEquals(1, f.first.get());
      assertEquals(1, f.next.get());
      assertTrue(f.path.contains("captured=alpha"));
      var report = Json.parse(out.toString());
      assertEquals(2, report.path("passed").asInt());
      assertEquals(2, report.path("attempts").asInt());
      assertFalse(out.toString().contains("alpha"));
      assertFalse(out.toString().contains("PRIVATE_NAME"));
      assertFalse(out.toString().contains("r2"));
      assertFalse(out.toString().contains("http"));
    } finally {
      f.close();
    }
  }

  @Test
  void recoveryDoesNotHideFailureAndLibraryJunit() throws Exception {
    var f = new WorkflowRunTest();
    f.temp = temp;
    f.setup();
    try {
      var w = f.workspace("/retry", "/next");
      new Store(temp).save(w);
      var p = f.plan();
      ((ObjectNode) p.at("/nodes/0")).put("onSuccess", "").put("onFailure", "next");
      ((ObjectNode) p.at("/nodes/1")).set("condition", Json.obj().put("kind", "previous-failed"));
      Store store = new Store(temp);
      var lib = WorkflowLibrary.save(
        store,
        "",
        Json.text(WorkflowLibrary.list(store), "revision"),
        p
      );
      var out = new ByteArrayOutputStream();
      assertEquals(
        2,
        run(
          new String[] { "--library-id", Json.text(lib, "selectedId"), "--format", "junit" },
          true,
          null,
          out
        )
      );
      assertEquals(1, f.first.get());
      assertEquals(1, f.next.get());
      assertTrue(out.toString().contains("failures=\"1\""));
      assertFalse(out.toString().contains("requestId"));
    } finally {
      f.close();
    }
  }

  @Test
  void cancelledStaleAndUnsupportedPlansNeverSend() throws Exception {
    var f = new WorkflowRunTest();
    f.temp = temp;
    f.setup();
    try {
      var w = f.workspace("/first", "/next");
      Store store = new Store(temp);
      store.save(w);
      WorkflowScenario.save(store, f.plan());
      assertEquals(3, run(new String[] {}, false, null, new ByteArrayOutputStream()));
      assertEquals(0, f.first.get());
      assertThrows(Exception.class, () ->
        run(
          new String[] {},
          true,
          () -> {
            try {
              store.save(w.deepCopy().put("name", "changed"));
            } catch (Exception e) {
              throw new RuntimeException(e);
            }
          },
          new ByteArrayOutputStream()
        )
      );
      assertEquals(0, f.first.get());
      store.save(w);
      assertThrows(Exception.class, () ->
        run(
          new String[] {},
          true,
          () -> {
            try {
              var changed = f.plan().put("name", "changed");
              WorkflowScenario.save(store, changed);
            } catch (Exception e) {
              throw new RuntimeException(e);
            }
          },
          new ByteArrayOutputStream()
        )
      );
      assertEquals(0, f.first.get());
      ((ObjectNode) w.at("/requests/1")).put("useSessionCookies", true);
      store.save(w);
      assertThrows(Exception.class, () ->
        run(new String[] {}, true, null, new ByteArrayOutputStream())
      );
      assertEquals(0, f.first.get());
    } finally {
      f.close();
    }
  }

  @Test
  void conditionSkipsAndIncompleteTraversalReports() {
    var result = Json.obj().put("state", "error").put("attempts", 1);
    result.set(
      "rows",
      Json.arr()
        .add(
          Json.obj()
            .put("node", "PRIVATE")
            .put("requestId", "SECRET")
            .put("outcome", "condition-false")
        )
        .add(Json.obj().put("outcome", "failed").put("status", 500))
    );
    var report = CliScenario.report(result);
    assertEquals(2, report.path("failed").asInt());
    assertEquals(1, report.path("skipped").asInt());
    assertEquals(3, report.path("requested").asInt());
    assertFalse(report.toString().contains("PRIVATE"));
    assertFalse(report.toString().contains("SECRET"));
  }
}
