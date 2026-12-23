package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.*;
import java.util.*;

/** Explicitly retained private application-level request; never exposed in normal run polling. */
final class Reproduction {

  static void validate(JsonNode r) {
    for (JsonNode h : r.path("headers"))
      Json.require(
        !h.path("enabled").asBoolean() ||
          !Set.of("cookie", "proxy-authorization").contains(
            Json.text(h, "key").toLowerCase(Locale.ROOT)
          ),
        "Private reproduction excludes cookie/proxy headers"
      );
    Json.require(
      Set.of("http", "graphql").contains(Json.text(r, "protocol")),
      "Private reproduction supports HTTP/GraphQL only"
    );
    Json.require(
      !r.path("useSessionCookies").asBoolean() &&
        !r.path("useClientCertificate").asBoolean() &&
        Json.text(r, "proxyUrl").isBlank() &&
        !r.path("upload").isObject(),
      "Private reproduction excludes cookies,certificates,proxies and files"
    );
    Json.require(
      Set.of("", "none", "bearer", "basic", "apiKey", "oauth2").contains(
        Json.text(r.path("auth"), "kind")
      ),
      "Private reproduction excludes generated/challenge/extension auth"
    );
  }

  static ObjectNode capture(URI uri, String method, Map<String, String> headers, byte[] body) {
    Json.require(body.length <= Json.LIMIT, "Reproduction body exceeds2MB");
    ObjectNode out = Json.obj()
      .put("version", 1)
      .put("url", uri.toASCIIString())
      .put("method", method)
      .put("bodyBase64", Base64.getEncoder().encodeToString(body));
    ObjectNode h = Json.obj();
    headers.forEach(h::put);
    out.set("headers", h);
    return out;
  }

  static ObjectNode prepare(Engine e, JsonNode args) throws Exception {
    Engine.Run run = e.run(Json.text(args, "id"));
    synchronized (run) {
      Json.require(
        !run.active() && Json.text(run.value, "state").equals("complete"),
        "Matching completed run required"
      );
      JsonNode r = args.path("request"),
        env = FolderVariables.environment(e.store, r, args.path("environment"));
      validate(r);
      Json.require(
        Json.text(run.value, "requestId").equals(Json.text(r, "id")) &&
          run.configurationFingerprint.equals(
            e.configurationFingerprint(r, env, new HashMap<>(e.secrets), args.path("extensions"))
          ),
        "Request,environment or session configuration changed; explicitly send again with retention enabled"
      );
      Json.require(
        run.reproduction != null,
        "No exact request retained. Enable private reproduction retention before an explicit send."
      );
      ObjectNode result = run.reproduction.deepCopy();
      result.put("observedStatus", run.value.path("status").asInt());
      return result;
    }
  }
}
