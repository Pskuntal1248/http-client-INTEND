package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class WorkflowLibraryTest {

  @TempDir
  Path temp;

  @Test
  void multipleDefinitionsFreshRevisionAndDeletion() throws Exception {
    Store s = new Store(temp);
    var empty = WorkflowLibrary.list(s);
    String rev = Json.text(empty, "revision");
    var first = WorkflowLibrary.save(s, "", rev, WorkflowScenarioTest.scenario());
    String id = Json.text(first, "selectedId");
    assertThrows(Exception.class, () ->
      WorkflowLibrary.save(s, "", rev, WorkflowScenarioTest.scenario())
    );
    var second = WorkflowLibrary.save(
      s,
      "",
      Json.text(first, "revision"),
      WorkflowScenarioTest.scenario().put("name", "Second")
    );
    assertEquals(2, second.path("entries").size());
    assertEquals(
      "Local graph fixture",
      WorkflowLibrary.load(s, id, Json.text(second, "revision"))
        .path("scenario")
        .path("name")
        .asText()
    );
    assertThrows(Exception.class, () -> WorkflowLibrary.load(s, id, rev));
    var deleted = WorkflowLibrary.delete(s, id, Json.text(second, "revision"));
    assertEquals(1, deleted.path("entries").size());
    assertThrows(Exception.class, () ->
      WorkflowLibrary.load(s, id, Json.text(deleted, "revision"))
    );
    assertFalse(Files.exists(WorkflowScenario.path(s)));
  }

  @Test
  void limitAndSymlink() throws Exception {
    Store s = new Store(temp);
    var list = WorkflowLibrary.list(s);
    for (int i = 0; i < 20; i++) list = WorkflowLibrary.save(
      s,
      "",
      Json.text(list, "revision"),
      WorkflowScenarioTest.scenario()
    );
    String rev = Json.text(list, "revision");
    assertThrows(Exception.class, () ->
      WorkflowLibrary.save(s, "", rev, WorkflowScenarioTest.scenario())
    );
    Files.delete(WorkflowLibrary.path(s));
    Files.createSymbolicLink(WorkflowLibrary.path(s), temp.resolve("other"));
    assertThrows(Exception.class, () -> WorkflowLibrary.list(s));
  }
}
