package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Explicit frozen saved contract batch for headless collection regression. */
final class CliContracts {

  static ArrayNode load(Store store, List<JsonNode> requests) throws Exception {
    Json.require(requests.size() <= 20, "Contract collection limit20 requests");
    ArrayNode out = Json.arr();
    for (JsonNode request : requests) {
      Json.require(
        Json.text(request, "protocol").equals("http"),
        "Contract collections support finite HTTP only"
      );
      JsonNode saved = ContractRecords.load(store, Json.text(request, "id"));
      Json.require(
        saved.path("found").asBoolean(),
        "Every contract step needs an explicitly saved association"
      );
      JsonNode a = saved.path("association");
      Json.require(
        Json.text(request, "method").equalsIgnoreCase(Json.text(a, "method")),
        "Saved contract method differs from request"
      );
      out.add(a.deepCopy());
    }
    return out;
  }

  static ObjectNode check(JsonNode association, JsonNode run) {
    String body = "incomplete",
      headers = "incomplete";
    try {
      body = Json.text(
        OpenApiContract.check(
          Json.text(association, "text"),
          Json.text(association, "path"),
          Json.text(association, "method"),
          run
        ),
        "state"
      );
    } catch (Exception ignored) {}
    try {
      headers = Json.text(
        OpenApiHeaders.check(
          Json.text(association, "text"),
          Json.text(association, "path"),
          Json.text(association, "method"),
          run
        ),
        "state"
      );
    } catch (Exception ignored) {}
    body = Set.of("passed", "violated", "incomplete").contains(body) ? body : "incomplete";
    headers = Set.of("passed", "violated", "incomplete").contains(headers) ? headers : "incomplete";
    String state =
      body.equals("violated") || headers.equals("violated")
        ? "violated"
        : body.equals("passed") && headers.equals("passed")
          ? "passed"
          : "incomplete";
    return Json.obj().put("state", state).put("body", body).put("headers", headers);
  }
}
