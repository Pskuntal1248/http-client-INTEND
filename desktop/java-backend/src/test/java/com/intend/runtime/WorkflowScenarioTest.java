package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class WorkflowScenarioTest {

  @TempDir
  Path temp;

  static ObjectNode node(String id, String request, String yes, String no) {
    var n = Json.obj()
      .put("id", id)
      .put("requestId", request)
      .put("repeat", 1)
      .put("retries", 0)
      .put("delayMs", 0)
      .put("onSuccess", yes)
      .put("onFailure", no);
    n.set("condition", Json.obj().put("kind", "always"));
    return n;
  }

  static ObjectNode scenario() {
    var s = Json.obj()
      .put("version", 1)
      .put("name", "Local graph fixture")
      .put("entry", "first")
      .put("maxSteps", 10);
    s.set(
      "nodes",
      Json.arr()
        .add(node("first", "r1", "next", ""))
        .add(node("next", "r1", "", "first"))
    );
    return s;
  }

  @Test
  void boundedCyclesAndExplicitBranchEdgesAreDataOnly() throws Exception {
    var s = scenario();
    assertEquals(s, WorkflowScenario.validate(s));
    assertEquals(2, WorkflowScenario.bind(s, GitWorkspaceTest.workspace()).path("nodes").size());
    assertThrows(Exception.class, () ->
      WorkflowScenario.validate(s.deepCopy().put("maxSteps", 501))
    );
    var missing = s.deepCopy();
    ((ObjectNode) missing.path("nodes").get(0)).put("onSuccess", "absent");
    assertThrows(Exception.class, () -> WorkflowScenario.validate(missing));
    var extra = s.deepCopy();
    ((ArrayNode) extra.path("nodes")).add(node("orphan", "r1", "", ""));
    assertThrows(Exception.class, () -> WorkflowScenario.validate(extra));
  }

  @Test
  void mutationRetriesMissingRequestsAndExpressionConditionsRefused() {
    var s = scenario();
    ((ObjectNode) s.path("nodes").get(0)).put("retries", 1);
    var w = GitWorkspaceTest.workspace();
    assertDoesNotThrow(() -> WorkflowScenario.bind(s, w));
    ((ObjectNode) w.path("requests").get(0)).put("method", "POST");
    assertThrows(Exception.class, () -> WorkflowScenario.bind(s, w));
    ((ObjectNode) s.path("nodes").get(0)).put("requestId", "missing");
    assertThrows(Exception.class, () -> WorkflowScenario.bind(s, w));
    ((ObjectNode) s.path("nodes").get(0)).set(
      "condition",
      Json.obj().put("kind", "script").put("code", "never execute")
    );
    assertThrows(Exception.class, () -> WorkflowScenario.validate(s));
  }

  @Test
  void scenarioPersistenceHasNoRequestValuesAndValidatesAgain() throws Exception {
    var store = new Store(temp);
    WorkflowScenario.save(store, scenario());
    assertEquals(scenario().toString(), WorkflowScenario.load(store).path("scenario").toString());
    assertFalse(Files.readString(WorkflowScenario.path(store)).contains("PRIVATE"));
    Files.writeString(WorkflowScenario.path(store), "{}");
    assertThrows(Exception.class, () -> WorkflowScenario.load(store));
  }
}
