package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class RunnerSelectionTest {

  @TempDir
  Path temp;

  @Test
  void explicitSaveLoadDeleteIsolatedAndStrict() throws Exception {
    Store s = new Store(temp);
    var v = Json.obj().put("version", 1);
    v.set("requestIds", Json.arr().add("b").add("a"));
    assertFalse(RunnerSelection.load(s).path("found").asBoolean());
    RunnerSelection.save(s, v);
    assertEquals(v.toString(), RunnerSelection.load(s).path("selection").toString());
    assertFalse(
      RunnerSelection.load(new Store(temp.resolve("other")))
        .path("found")
        .asBoolean()
    );
    v.set("requestIds", Json.arr().add("a").add("a"));
    assertThrows(Exception.class, () -> RunnerSelection.save(s, v));
    assertEquals("b", RunnerSelection.load(s).at("/selection/requestIds/0").asText());
    RunnerSelection.delete(s);
    assertFalse(RunnerSelection.load(s).path("found").asBoolean());
    v.set("requestIds", Json.arr());
    assertThrows(Exception.class, () -> RunnerSelection.validate(v));
  }
}
