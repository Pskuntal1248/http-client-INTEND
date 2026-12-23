package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class RunnerContractsTest {

  @TempDir
  Path temp;

  @Test
  void exactFrozenReviewStaleAndUnrelatedRunRefusal() throws Exception {
    var f = new RuntimeTest();
    f.temp = temp;
    f.setup();
    try {
      var helper = new CliContractsTest();
      var request = f.req("/ok");
      try (var e = new Engine(new Store(temp))) {
        ContractRecords.save(e.store, helper.association(Json.text(request, "id"), "object"));
        var requests = Json.arr().add(request);
        var review = e.runnerContracts.prepare(requests);
        String ticket = Json.text(review, "ticket");
        ContractRecords.save(e.store, helper.association(Json.text(request, "id"), "array"));
        String stale = ticket;
        assertThrows(Exception.class, () -> e.runnerContracts.approve(stale, requests));
        review = e.runnerContracts.prepare(requests);
        ticket = Json.text(review, "ticket");
        e.runnerContracts.approve(ticket, requests);
        ContractRecords.save(e.store, helper.association(Json.text(request, "id"), "object"));
        var run = e.new Run(request);
        run.value.put("state", "complete").put("status", 200).put("body", "{}");
        ((ArrayNode) run.value.path("headers"))
          .add(Json.pair("Content-Type", "application/json"))
          .add(Json.pair("X-Fixture", "present"));
        e.runs.put(run.id, run);
        assertEquals("violated", Json.text(e.runnerContracts.check(ticket, run.id), "state"));
        String active = ticket;
        assertThrows(Exception.class, () -> e.runnerContracts.check(active, run.id));
        var other = e.new Run(request.deepCopy().put("url", "http://elsewhere.invalid/"));
        other.value.put("state", "complete");
        e.runs.put(other.id, other);
        assertThrows(Exception.class, () -> e.runnerContracts.check(active, other.id));
        e.clear();
        assertThrows(Exception.class, () -> e.runnerContracts.check(active, run.id));
      }
    } finally {
      f.cleanup();
    }
  }

  @Test
  void unapprovedChangedRequestExpiryAndMissingAssociationRefuse() throws Exception {
    var helper = new CliContractsTest();
    var f = new RuntimeTest();
    f.temp = temp;
    f.setup();
    try (var e = new Engine(new Store(temp))) {
      var request = f.req("/ok");
      ContractRecords.save(e.store, helper.association(Json.text(request, "id"), "object"));
      var requests = Json.arr().add(request);
      var review = e.runnerContracts.prepare(requests);
      String ticket = Json.text(review, "ticket");
      assertThrows(Exception.class, () -> e.runnerContracts.check(ticket, "none"));
      assertThrows(Exception.class, () ->
        e.runnerContracts.approve(ticket, Json.arr().add(request.deepCopy().put("name", "changed")))
      );
      e.runnerContracts.expires = 0;
      assertThrows(Exception.class, () -> e.runnerContracts.approve(ticket, requests));
      assertThrows(Exception.class, () ->
        e.runnerContracts.prepare(Json.arr().add(request.deepCopy().put("id", "missing")))
      );
    } finally {
      f.cleanup();
    }
  }
}
