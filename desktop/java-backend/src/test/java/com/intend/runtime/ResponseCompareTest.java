package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class ResponseCompareTest {

  @TempDir
  Path root;

  @Test
  void exactOriginalRunsOmitValuesAndRefuseActiveMissing() throws Exception {
    try (var e = new Engine(new Store(root))) {
      var req = Json.obj()
        .put("id", "r")
        .put("name", "x")
        .put("method", "GET")
        .put("protocol", "http");
      var a = e.new Run(req);
      var b = e.new Run(req);
      a.value.put("state", "complete").put("body", "{\"x\":\"PRIVATE_OLD\"}").put("status", 200);
      b.value
        .put("state", "complete")
        .put("body", "{\"x\":\"PRIVATE_NEW\",\"n\":1}")
        .put("status", 201);
      e.runs.put(a.id, a);
      e.runs.put(b.id, b);
      var args = Json.obj().put("beforeId", a.id).put("afterId", b.id);
      var r = ResponseCompare.compare(e, args);
      assertEquals(2, r.path("changes").size());
      assertFalse(r.toString().contains("PRIVATE_"));
      assertTrue(r.path("sameRequestId").asBoolean());
      assertFalse(r.path("bodyTextEqual").asBoolean());
      b.value.put("state", "running");
      assertThrows(Exception.class, () -> ResponseCompare.compare(e, args));
      b.value.put("state", "complete").put("body", "private-nonJSON");
      assertEquals(
        "text-equality-only-nonJSON",
        Json.text(ResponseCompare.compare(e, args), "bodyComparison")
      );
      assertThrows(Exception.class, () ->
        ResponseCompare.compare(e, args.deepCopy().put("beforeId", "missing"))
      );
      assertThrows(Exception.class, () ->
        ResponseCompare.compare(e, args.deepCopy().put("beforeId", b.id))
      );
    }
  }

  @Test
  void typeArraysEscapesAndNoPartialBounds() throws Exception {
    var changes = Json.arr();
    int[] counts = { 0, 0 };
    ResponseCompare.walk(
      Json.parse("{\"a/b~c\":1,\"items\":[1],\"value\":\"OLD_SECRET\"}"),
      Json.parse("{\"a/b~c\":\"s\",\"items\":[1,2],\"value\":\"NEW_SECRET\"}"),
      "",
      changes,
      0,
      counts
    );
    assertEquals("/a~1b~0c", changes.get(0).path("path").asText());
    assertEquals("type_changed", changes.get(0).path("change").asText());
    assertEquals(1, counts[1]);
    assertTrue(changes.toString().contains("array_length_changed"));
    assertFalse(changes.toString().contains("SECRET"));
    assertThrows(Exception.class, () ->
      ResponseCompare.walk(Json.obj(), Json.obj(), "", Json.arr(), 33, new int[2])
    );
    var many = Json.obj();
    for (int i = 0; i < 501; i++) many.put("k" + i, i);
    assertThrows(Exception.class, () ->
      ResponseCompare.walk(Json.obj(), many, "", Json.arr(), 0, new int[2])
    );
  }

  @Test
  void matchingConfigurationGuardNoFingerprintDisclosure() throws Exception {
    try (var e = new Engine(new Store(root))) {
      var req = Json.obj()
        .put("id", "r")
        .put("name", "x")
        .put("method", "GET")
        .put("protocol", "http");
      var a = e.new Run(req);
      var b = e.new Run(req);
      for (var run : java.util.List.of(a, b)) {
        run.value.put("state", "complete").put("body", "{}");
        e.runs.put(run.id, run);
      }
      var args = Json.obj()
        .put("beforeId", a.id)
        .put("afterId", b.id)
        .put("requireMatchingConfiguration", true);
      assertThrows(Exception.class, () -> ResponseCompare.compare(e, args));
      var env = Json.empty().path("environments").get(0);
      a.configurationFingerprint = e.configurationFingerprint(
        req,
        env,
        java.util.Map.of("request:r:auth", "PRIVATE_SECRET")
      );
      b.configurationFingerprint = e.configurationFingerprint(
        req,
        env,
        java.util.Map.of("request:r:auth", "PRIVATE_SECRET")
      );
      var result = ResponseCompare.compare(e, args);
      assertTrue(result.path("sameExecutionConfiguration").asBoolean());
      assertFalse(result.toString().contains(a.configurationFingerprint));
      assertFalse(result.toString().contains("PRIVATE_SECRET"));
      b.configurationFingerprint = e.configurationFingerprint(
        req,
        env,
        java.util.Map.of("request:r:auth", "CHANGED")
      );
      assertThrows(Exception.class, () -> ResponseCompare.compare(e, args));
      assertNotEquals(
        e.configurationFingerprint(req, env, java.util.Map.of()),
        e.configurationFingerprint(req, env, java.util.Map.of("capture:x", "changed"))
      );
      assertEquals(
        e.configurationFingerprint(req, env, java.util.Map.of()),
        e.configurationFingerprint(req, env, java.util.Map.of("ai:provider", "unrelated"))
      );
    }
  }
}
