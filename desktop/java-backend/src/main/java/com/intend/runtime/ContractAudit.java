package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;

/** Saved contract response/header audit of exact retained run IDs,not current editor data. */
final class ContractAudit {

  static ObjectNode audit(Engine engine, JsonNode args) throws Exception {
    Json.fields(args, Set.of("runIds"), "contract audit");
    JsonNode ids = args.path("runIds");
    Json.require(
      ids.isArray() && ids.size() >= 1 && ids.size() <= 20,
      "Choose1..20exactretainedrunIDs"
    );
    Set<String> seen = new HashSet<>();
    ArrayNode rows = Json.arr();
    for (JsonNode value : ids) {
      Json.require(value.isTextual() && seen.add(value.asText()), "Distinct runIDsrequired");
      var run = engine.run(value.asText());
      JsonNode completed = run.snapshot();
      Json.require(
        Json.text(completed, "state").equals("complete") &&
          run.originalProtocol.equals("http") &&
          completed.path("events").isEmpty(),
        "Every selected run must be completed HTTP without streaming"
      );
      String request = Json.text(completed, "requestId");
      ObjectNode row = Json.obj()
        .put("runId", value.asText())
        .put("requestId", request)
        .put("status", completed.path("status").asInt());
      rows.add(row);
      JsonNode saved = ContractRecords.load(engine.store, request);
      if (!saved.path("found").asBoolean()) {
        row.put("state", "not-associated");
        continue;
      }
      JsonNode a = saved.path("association");
      String text = Json.text(a, "text"),
        path = Json.text(a, "path"),
        method = Json.text(a, "method");
      row
        .put(
          "contractSha256",
          HexFormat.of().formatHex(
            MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8))
          )
        )
        .put("operation", method.toUpperCase(Locale.ROOT) + " " + path);
      if (!run.originalMethod.equalsIgnoreCase(method)) {
        row.put("state", "method-mismatch");
        continue;
      }
      ObjectNode body = OpenApiContract.check(text, path, method, completed);
      body.remove("assertionDraft");
      JsonNode headers = OpenApiHeaders.check(text, path, method, completed);
      row.set("body", body);
      row.set("headers", headers);
      row.put("state", "checked");
    }
    ObjectNode report = Json.obj()
      .put("format", "intend-saved-contract-run-audit-v1")
      .put(
        "note",
        "Offline response-body/header subsets against current explicitly saved local contract,not contract frozen at execution. Exact retained run IDs/originalmethod/requestID used,never current editor body/response. Contract SHA256 pins audit spec. No request/wire/path/security validation or live server assurance. Not-associated/method-mismatch/incomplete are not passes. No actual values/spec/draft included;schema paths/request IDs/operation names may be private. No network/model/save."
      );
    report.set("runs", rows);
    return report;
  }
}
