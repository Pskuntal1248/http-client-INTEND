package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class ContractAuditTest {

  @TempDir
  Path temp;

  @Test
  void exactRetainedRunsCurrentSavedSpecAndNoValues() throws Exception {
    try (var e = new Engine(new Store(temp))) {
      var request = Json.obj().put("id", "r").put("method", "GET").put("protocol", "http");
      var run = e.new Run(request);
      e.runs.put(run.id, run);
      run.value
        .put("state", "complete")
        .put("status", 200)
        .put("body", "{\"private_actual_value\":\"private-token\"}");
      ((com.fasterxml.jackson.databind.node.ArrayNode) run.value.path("headers")).add(
        Json.pair("Content-Type", "application/json")
      );
      var args = Json.obj();
      args.set("runIds", Json.arr().add(run.id));
      assertEquals("not-associated", ContractAudit.audit(e, args).at("/runs/0/state").asText());
      String spec =
        "{\"openapi\":\"3.0.0\",\"paths\":{\"/x\":{\"get\":{\"responses\":{\"200\":{\"content\":{\"application/json\":{\"schema\":{\"type\":\"object\",\"required\":[\"missing\"]}}}}}}}}}";
      ContractRecords.save(
        e.store,
        Json.obj().put("requestId", "r").put("text", spec).put("path", "/x").put("method", "get")
      );
      request.put("id", "changed").put("method", "POST");
      var report = ContractAudit.audit(e, args);
      assertEquals("r", report.at("/runs/0/requestId").asText());
      assertEquals("violated", report.at("/runs/0/body/state").asText());
      assertEquals(64, report.at("/runs/0/contractSha256").asText().length());
      assertFalse(report.toString().contains("private-token"));
      assertFalse(report.toString().contains("assertionDraft"));
      assertThrows(Exception.class, () ->
        ContractAudit.audit(e, Json.obj().set("runIds", Json.arr().add(run.id).add(run.id)))
      );
      run.value.put("state", "error");
      assertThrows(Exception.class, () -> ContractAudit.audit(e, args));
    }
  }
}
