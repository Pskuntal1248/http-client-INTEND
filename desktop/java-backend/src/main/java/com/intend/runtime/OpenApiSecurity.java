package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Configuration presence hints only. Never authorizes,validates credentials or sends. */
final class OpenApiSecurity {

  static JsonNode check(
    String text,
    String path,
    String method,
    JsonNode request
  ) throws Exception {
    Json.validateRequest(request);
    Json.require(
      Json.text(request, "protocol").equals("http") &&
        Json.text(request, "method").equalsIgnoreCase(method),
      "HTTP matching method required"
    );
    JsonNode spec = OpenApiContract.spec(text),
      item = OpenApiContract.ref(spec, spec.path("paths").path(path)),
      op = OpenApiContract.ref(spec, item.path(method.toLowerCase(Locale.ROOT)));
    Json.require(op.isObject(), "Selected operation missing");
    JsonNode requirements = op.has("security") ? op.path("security") : spec.path("security");
    ObjectNode report = Json.obj()
      .put("kind", "offline-security-presence-hints-v1")
      .put("state", "incomplete")
      .put(
        "note",
        "Configuration hints only,not authentication/authorization/credential validity or wire assurance. Session secrets,token scopes,cookies,certificates,environment expansion,server policy and credential values not inspected. Alternative requirement objects are OR,schemes within each are AND. No values copied. Scheme names/scopes may be private."
      );
    ArrayNode alternatives = Json.arr();
    report.set("alternatives", alternatives);
    if (
      requirements.isMissingNode() || (requirements.isArray() && requirements.isEmpty())
    ) return report
      .put("declaredSecurity", "none-or-unspecified")
      .put(
        "note",
        "No requirement in selected operation/inheritance,not proof endpoint is public. No request/authentication attempt."
      );
    Json.require(
      requirements.isArray() && requirements.size() <= 20,
      "Security alternatives bound20"
    );
    for (JsonNode requirement : requirements) {
      Json.require(
        requirement.isObject() && requirement.size() <= 20,
        "Schemes per alternative bound20"
      );
      ObjectNode alternative = Json.obj().put("anonymousAllowedBySpec", requirement.isEmpty());
      ArrayNode checks = Json.arr();
      alternative.set("schemes", checks);
      alternatives.add(alternative);
      var fields = requirement.fields();
      while (fields.hasNext()) {
        var entry = fields.next();
        String name = entry.getKey();
        JsonNode scopes = entry.getValue();
        Json.require(scopes.isArray() && scopes.size() <= 100, "Scope count bound100");
        for (JsonNode scope : scopes)
          Json.require(
            scope.isTextual() && scope.asText().length() <= 500,
            "Scope must bounded text"
          );
        ObjectNode row = Json.obj().put("name", name).put("state", "unknown");
        checks.add(row);
        JsonNode definition = spec.path("components").path("securitySchemes").path(name);
        if (definition.isMissingNode()) {
          row.put("code", "security-scheme-definition-missing");
          continue;
        }
        JsonNode scheme = OpenApiContract.ref(spec, definition);
        String type = Json.text(scheme, "type"),
          auth = Json.text(request.path("auth"), "kind");
        boolean present = false,
          supported = true;
        String mechanism = "";
        if (type.equals("apiKey")) {
          String location = Json.text(scheme, "in"),
            key = Json.text(scheme, "name");
          if (!Set.of("header", "query").contains(location) || key.isBlank() || !scopes.isEmpty()) {
            supported = false;
          } else {
            mechanism = location + " configured field";
            for (JsonNode pair : request.path(location.equals("header") ? "headers" : "params"))
              if (
                pair.path("enabled").asBoolean() &&
                (location.equals("header")
                  ? Json.text(pair, "key").equalsIgnoreCase(key)
                  : Json.text(pair, "key").equals(key))
              ) present = true;
            if (location.equals("header") && auth.equals("apiKey")) {
              String custom = Json.text(request.path("auth"), "headerName");
              present |= (custom.isBlank() ? "x-api-key" : custom).equalsIgnoreCase(key);
            }
            if (
              location.equals("query") &&
              (Json.text(request, "url").contains("?") || Json.text(request, "url").contains("{{"))
            ) {
              row.put("code", "URL-query-template-not-inspected");
              continue;
            }
          }
        } else if (type.equals("http")) {
          if (!scopes.isEmpty()) {
            supported = false;
          } else {
            String http = Json.text(scheme, "scheme").toLowerCase(Locale.ROOT);
            mechanism = "request auth selector (manual Authorization not interpreted)";
            if (http.equals("basic")) present = auth.equals("basic");
            else if (http.equals("bearer")) present = Set.of("bearer", "jwt", "oauth2").contains(
              auth
            );
            else if (http.equals("digest")) present = auth.equals("digest");
            else supported = false;
          }
        } else if (type.equals("oauth2") || type.equals("openIdConnect")) {
          mechanism = "OAuth selector only;acquired grant/scopes/issuer unknown";
          present = auth.equals("oauth2");
          row.put("requiredScopeCount", scopes.size());
        } else supported = false;
        row
          .put("mechanism", mechanism)
          .put(
            "state",
            supported ? (present ? "configured-not-verified" : "not-detected") : "unknown"
          )
          .put(
            "code",
            supported
              ? "presence-is-not-validity-or-disclosure-approval"
              : "unsupported-security-mechanism"
          );
      }
    }
    return report;
  }
}
