package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** One reviewed frozen response-contract batch,private in the selected runtime session. */
final class RunnerContracts {

  final Engine owner;
  String ticket;
  long expires;
  boolean approved;
  List<JsonNode> requests;
  ArrayNode associations;
  final Set<String> checked = new HashSet<>();

  RunnerContracts(Engine owner) {
    this.owner = owner;
  }

  synchronized ObjectNode prepare(JsonNode input) throws Exception {
    clear();
    Json.require(
      input.isArray() && input.size() > 0 && input.size() <= 20,
      "Select1..20HTTPrequests for saved contract mode"
    );
    requests = new ArrayList<>();
    Set<String> ids = new HashSet<>();
    for (JsonNode r : input) {
      Json.validateRequest(r);
      Json.require(ids.add(Json.text(r, "id")), "Distinct contract request IDs required");
      requests.add(r.deepCopy());
    }
    associations = CliContracts.load(owner.store, requests);
    ticket = UUID.randomUUID().toString();
    expires = System.currentTimeMillis() + 120000;
    ObjectNode review = Json.obj()
      .put("ticket", ticket)
      .put("expiresAt", expires)
      .put(
        "notice",
        "Private exact frozen saved response-body/header associations. May include spec examples/paths. Both subsets must pass;unsupported/no header definitions incomplete. Explicit operation association is not wire path truth. No requests/model/save during review. Request/destination/send limits are separately confirmed by runner. Credentials and runtime data not frozen here. After approval,copies retained at most10minutes/500checks;not filesystem lock."
      );
    review.set("associations", associations.deepCopy());
    return review;
  }

  synchronized void approve(String id, JsonNode input) throws Exception {
    require(id, false);
    Json.require(!approved, "Contract approval already consumed;prepare a new batch");
    Json.require(
      input.equals(Json.arr().addAll(requests)),
      "Runner requests changed during contract review"
    );
    Json.require(
      CliContracts.load(owner.store, requests).equals(associations),
      "Saved contracts changed;review again before any send"
    );
    approved = true;
    expires = System.currentTimeMillis() + 600000;
  }

  void require(String id, boolean active) {
    Json.require(
      ticket != null &&
        ticket.equals(id) &&
        System.currentTimeMillis() < expires &&
        (!active || approved),
      "Contract review missing,expired or not approved"
    );
  }

  static String hash(JsonNode request) {
    try {
      return java.util.HexFormat.of().formatHex(
        java.security.MessageDigest.getInstance("SHA-256").digest(
          request.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)
        )
      );
    } catch (Exception e) {
      throw new IllegalArgumentException("Could not identify exact request");
    }
  }

  synchronized void before(String id, JsonNode request) {
    require(id, true);
    Json.require(
      requests.stream().anyMatch(r -> r.equals(request)),
      "Request changed from reviewed contract batch"
    );
  }

  synchronized ObjectNode check(String id, String runId) throws Exception {
    require(id, true);
    Json.require(
      checked.size() < 500 && !checked.contains(runId),
      "Contract run already checked or500check limit"
    );
    Engine.Run run = owner.run(runId);
    int at = -1;
    for (int i = 0; i < requests.size(); i++) if (
      hash(requests.get(i)).equals(run.originalRequestHash)
    ) at = i;
    Json.require(
      at >= 0 && run.originalProtocol.equals("http"),
      "Run does not match reviewed exact request"
    );
    Json.require(!run.active(), "Wait for terminal response before contract check");
    checked.add(runId);
    return CliContracts.check(associations.get(at), run.snapshot());
  }

  synchronized void clear() {
    ticket = null;
    requests = null;
    associations = null;
    approved = false;
    checked.clear();
  }
}
