package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class RunnerPlanTest {

  @TempDir
  Path temp;

  @Test
  void roundtripIsolationInvalidPreservesAndDelete() throws Exception {
    var a = new Store(temp.resolve("a"));
    var b = new Store(temp.resolve("b"));
    var p = Json.obj()
      .put("version", 1)
      .put("repeats", 2)
      .put("delayMs", 10)
      .put("stopOnFailure", false);
    p.set(
      "steps",
      Json.arr().add(Json.obj().put("requestId", "r").put("condition", "previous-failed"))
    );
    RunnerPlan.save(a, p);
    assertEquals(p.toString(), RunnerPlan.load(a).path("plan").toString());
    assertFalse(RunnerPlan.load(b).path("found").asBoolean());
    assertThrows(Exception.class, () -> RunnerPlan.save(a, p.deepCopy().put("repeats", 100)));
    assertEquals(p.toString(), RunnerPlan.load(a).path("plan").toString());
    var bad = p.deepCopy();
    ((com.fasterxml.jackson.databind.node.ArrayNode) bad.path("steps")).add(
      bad.path("steps").get(0)
    );
    assertThrows(Exception.class, () -> RunnerPlan.validate(bad));
    assertThrows(Exception.class, () ->
      RunnerPlan.validate(p.deepCopy().put("secret", "must-refuse"))
    );
    assertThrows(Exception.class, () ->
      RunnerPlan.validate(p.deepCopy().put("repeats", 4294967297L))
    );
    RunnerPlan.delete(a);
    assertFalse(RunnerPlan.load(a).path("found").asBoolean());
  }
}
