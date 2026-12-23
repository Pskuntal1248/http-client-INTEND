package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;

final class Json {

  static final ObjectMapper M = new ObjectMapper().enable(
    DeserializationFeature.FAIL_ON_TRAILING_TOKENS
  );
  static final int LIMIT = 2 * 1024 * 1024;

  static ObjectNode obj() {
    return M.createObjectNode();
  }

  static ArrayNode arr() {
    return M.createArrayNode();
  }

  static JsonNode parse(String s) throws IOException {
    return M.readTree(s);
  }

  static String text(JsonNode n, String key) {
    return n.path(key).asText("");
  }

  static String text(JsonNode n) {
    return n.isTextual() ? n.asText() : n.toString();
  }

  static boolean sensitive(String s) {
    return Pattern.compile(
      "token|secret|password|passphrase|passwd|private[-_]?key|session|authorization|cookie|api[-_]?key|credential",
      Pattern.CASE_INSENSITIVE
    )
      .matcher(s)
      .find();
  }

  static void require(boolean v, String error) {
    if (!v) throw new IllegalArgumentException(error);
  }

  static URI url(String s, boolean ws) {
    require(s.length() <= 8192, "Endpoint URL exceeds 8192 characters");
    URI u;
    try {
      u = URI.create(s);
    } catch (Exception e) {
      throw new IllegalArgumentException("Invalid endpoint URL");
    }
    require(
      (ws ? Set.of("ws", "wss") : Set.of("http", "https")).contains(u.getScheme()) &&
        u.getHost() != null &&
        u.getRawUserInfo() == null &&
        u.getRawFragment() == null,
      "Use an http(s) or ws(s) URL without credentials or fragment"
    );
    return u;
  }

  static String interpolate(String s, Map<String, String> vars) {
    // One pass: substituted secret values are data, never another template program.
    var matcher = Pattern.compile("\\{\\{([^{}]+)\\}\\}").matcher(s);
    StringBuilder out = new StringBuilder();
    int end = 0;
    while (matcher.find()) {
      require(
        !s.substring(end, matcher.start()).contains("{{"),
        "Unresolved variable. Check environment and session secrets."
      );
      String value = vars.get(matcher.group(1));
      require(value != null, "Unresolved variable. Check environment and session secrets.");
      require(
        (long) out.length() + matcher.start() - end + value.length() <= LIMIT,
        "Expanded template exceeds 2 MB"
      );
      out.append(s, end, matcher.start()).append(value);
      end = matcher.end();
    }
    require((long) out.length() + s.length() - end <= LIMIT, "Expanded template exceeds 2 MB");
    out.append(s, end, s.length());
    require(
      !s.substring(end).contains("{{"),
      "Unresolved variable. Check environment and session secrets."
    );
    String result = out.toString();
    require(
      result.getBytes(StandardCharsets.UTF_8).length <= LIMIT,
      "Expanded template exceeds 2 MB"
    );
    return result;
  }

  static void fields(JsonNode n, Set<String> allowed, String label) {
    require(n.isObject(), "Invalid " + label);
    n.fieldNames().forEachRemaining(k ->
      require(allowed.contains(k), "Unsupported " + label + " field: " + k)
    );
  }

  static void validateRequest(JsonNode r) {
    fields(
      r,
      Set.of(
        "id",
        "name",
        "collection",
        "environmentId",
        "protocol",
        "method",
        "url",
        "headers",
        "params",
        "body",
        "variables",
        "auth",
        "assertions",
        "captures",
        "notes",
        "upload",
        "operationName",
        "jsonComments",
        "ai",
        "bodyMode",
        "form",
        "timeoutMs",
        "headerTimeoutMs",
        "useSessionCookies",
        "useClientCertificate",
        "proxyUrl"
      ),
      "request"
    );
    if (r.has("proxyUrl")) {
      require(r.path("proxyUrl").isTextual(), "Proxy URL must be string");
      String proxy = text(r, "proxyUrl");
      if (!proxy.isBlank()) {
        URI u = url(proxy, false);
        require(
          text(r, "protocol").equals("http") &&
            u.getScheme().equals("http") &&
            u.getPort() > 0 &&
            u.getRawQuery() == null &&
            (u.getRawPath().isEmpty() || u.getRawPath().equals("/")),
          "Proxy subset requires HTTPrequest and http://host:port without credentials,path,query"
        );
      }
    }
    require(
      !r.path("useClientCertificate").asBoolean() || text(r, "protocol").equals("http"),
      "Client certificates support HTTP only"
    );
    require(
      !r.has("useClientCertificate") || r.path("useClientCertificate").isBoolean(),
      "Invalid client certificate opt-in"
    );
    require(
      !r.has("useSessionCookies") || r.path("useSessionCookies").isBoolean(),
      "Invalid cookie opt-in"
    );
    require(
      !r.has("headerTimeoutMs") ||
        (r.path("headerTimeoutMs").isIntegralNumber() &&
          r.path("headerTimeoutMs").asLong() >= 100 &&
          r.path("headerTimeoutMs").asLong() <= 300000),
      "Header timeout must be100..300000ms for HTTP/GraphQL/SSE"
    );
    require(
      !r.has("timeoutMs") ||
        (r.path("timeoutMs").isIntegralNumber() &&
          r.path("timeoutMs").asLong() >= 100 &&
          r.path("timeoutMs").asLong() <= 300000),
      "Timeout must be100..300000ms"
    );
    require(
      !r.has("bodyMode") ||
        (r.path("bodyMode").isTextual() &&
          Set.of("raw", "urlencoded", "multipart").contains(text(r, "bodyMode"))),
      "Invalid body mode"
    );
    if (r.has("form")) {
      require(r.path("form").isArray() && r.path("form").size() <= 1000, "Invalid form rows");
      for (JsonNode p : r.path("form")) {
        fields(p, Set.of("key", "value", "enabled", "secret"), "form row");
        require(
          p.path("key").isTextual() &&
            p.path("value").isTextual() &&
            p.path("enabled").isBoolean() &&
            p.path("secret").isBoolean(),
          "Invalid form row"
        );
      }
    }
    require(
      !r.has("jsonComments") || r.path("jsonComments").isBoolean(),
      "Invalid JSON comment mode"
    );
    fields(
      r.path("auth"),
      Set.of(
        "kind",
        "username",
        "secret",
        "claims",
        "tokenUrl",
        "clientId",
        "scope",
        "headerName",
        "region",
        "service",
        "pluginId"
      ),
      "authentication"
    );
    require(
      r.path("collection").isTextual() &&
        text(r, "collection").length() <= 1200 &&
        text(r, "name").length() <= 500 &&
        text(r, "id").length() <= 200,
      "Invalid request metadata"
    );
    for (String key : List.of("id", "name", "body", "variables", "url"))
      require(r.path(key).isTextual(), "Invalid request " + key);
    for (String key : List.of(
      "claims",
      "tokenUrl",
      "clientId",
      "scope",
      "username",
      "secret",
      "headerName",
      "region",
      "service",
      "pluginId"
    ))
      require(
        !r.path("auth").has(key) || r.path("auth").path(key).isTextual(),
        "Invalid authentication " + key
      );

    if (r.has("ai")) {
      JsonNode ai = r.path("ai");
      fields(
        ai,
        Set.of(
          "provider",
          "model",
          "system",
          "maxOutputTokens",
          "stream",
          "sampling",
          "outputFormat"
        ),
        "AI request"
      );
      if (ai.has("outputFormat")) require(
        ai.path("outputFormat").isTextual() &&
          Set.of("default", "json_object").contains(text(ai, "outputFormat")),
        "Invalid AI output format"
      );
      if (ai.has("sampling")) {
        JsonNode q = ai.path("sampling");
        fields(q, Set.of("kind", "value"), "AI sampling");
        String kind = text(q, "kind");
        require(
          Set.of("temperature", "top_p").contains(kind) &&
            q.path("value").isNumber() &&
            Double.isFinite(q.path("value").asDouble()) &&
            q.path("value").asDouble() >= 0 &&
            q.path("value").asDouble() <= (kind.equals("temperature") ? 2 : 1),
          "Invalid AI sampling override"
        );
      }
      require(!ai.has("stream") || ai.path("stream").isBoolean(), "Invalid stream setting");
      require(
        Set.of("custom", "openai", "anthropic", "gemini", "openrouter").contains(
          text(ai, "provider")
        ) &&
          ai.path("model").isTextual() &&
          text(ai, "model").length() <= 200 &&
          ai.path("system").isTextual() &&
          text(ai, "system").length() <= 10000 &&
          ai.path("maxOutputTokens").isIntegralNumber() &&
          ai.path("maxOutputTokens").asInt() >= 1 &&
          ai.path("maxOutputTokens").asInt() <= 8192,
        "Invalid AI request settings"
      );
    }
    require(!r.has("notes") || r.path("notes").isTextual(), "Invalid request notes");
    require(
      !r.has("operationName") || r.path("operationName").isTextual(),
      "Invalid GraphQL operation name"
    );
    require(
      r.isObject() && !text(r, "id").isBlank() && !text(r, "name").isBlank(),
      "Request needs a name and ID"
    );
    require(
      text(r, "url").length() <= 8192 &&
        text(r, "body").getBytes(StandardCharsets.UTF_8).length <= LIMIT,
      "Request exceeds size limits"
    );
    require(
      Set.of("http", "graphql", "websocket", "sse", "ai", "socketio", "mqtt", "grpc").contains(
        text(r, "protocol")
      ),
      "Unsupported protocol"
    );
    require(
      Set.of("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS").contains(
        text(r, "method")
      ),
      "Unsupported method"
    );
    if (text(r.path("auth"), "kind").equals("plugin")) require(
      Set.of("http", "graphql").contains(text(r, "protocol")),
      "Auth extensions support HTTP/GraphQL only"
    );
    if (text(r.path("auth"), "kind").equals("digest")) require(
      text(r, "protocol").equals("http") &&
        Set.of("", "raw").contains(text(r, "bodyMode")) &&
        !r.path("upload").isObject() &&
        !r.path("jsonComments").asBoolean(),
      "Digest supports raw HTTP only, without uploads or JSON comment transformation"
    );
    if (text(r.path("auth"), "kind").equals("awsSigV4")) require(
      text(r, "protocol").equals("http") &&
        Set.of("", "raw").contains(text(r, "bodyMode")) &&
        !r.path("upload").isObject() &&
        !r.path("jsonComments").asBoolean(),
      "AWS subset supports raw HTTP only"
    );
    require(
      Set.of(
        "",
        "none",
        "basic",
        "bearer",
        "apiKey",
        "jwt",
        "oauth2",
        "awsSigV4",
        "digest",
        "plugin"
      ).contains(text(r.path("auth"), "kind")),
      "Unsupported authentication type"
    );
    for (String k : List.of("headers", "params", "captures", "assertions")) {
      require(r.path(k).isArray() && r.path(k).size() <= 1000, "Invalid or oversized " + k);
      for (JsonNode p : r.path(k)) {
        fields(
          p,
          k.equals("assertions")
            ? Set.of("target", "operator", "expected")
            : Set.of("key", "value", "enabled", "secret"),
          k
        );
        if (k.equals("assertions")) require(
          p.path("target").isTextual() &&
            p.path("operator").isTextual() &&
            p.path("expected").isTextual(),
          "Invalid assertion"
        );
        else require(
          p.path("key").isTextual() &&
            p.path("value").isTextual() &&
            p.path("enabled").isBoolean() &&
            (!p.has("secret") || p.path("secret").isBoolean()),
          "Invalid request pair"
        );
      }
    }
    JsonNode upload = r.path("upload");
    if (!upload.isMissingNode() && !upload.isNull()) {
      fields(upload, Set.of("name", "data", "mime", "fieldName"), "upload");
      require(
        !upload.has("fieldName") ||
          (upload.path("fieldName").isTextual() &&
            text(upload, "fieldName").matches("[A-Za-z0-9_.\\-]{1,200}")),
        "Invalid file field name"
      );
      for (String key : List.of("name", "data", "mime"))
        require(upload.path(key).isTextual(), "Invalid upload " + key);
      require(
        text(r, "protocol").equals("http") &&
          text(upload, "data").length() <= 14 * 1024 * 1024 &&
          text(upload, "name").length() <= 255 &&
          !text(upload, "name").matches("(?s).*[\\r\\n\"].*") &&
          text(upload, "mime").length() <= 150 &&
          !text(upload, "mime").matches("(?s).*[\\r\\n].*"),
        "Invalid upload"
      );
    }
  }

  static void validateWorkspace(JsonNode w) {
    fields(
      w,
      Set.of(
        "version",
        "name",
        "requests",
        "environments",
        "selectedEnvironment",
        "extensionPacks",
        "extensions"
      ),
      "workspace"
    );

    require(
      w.isObject() &&
        w.path("version").asInt() != 0 &&
        w.path("version").asInt() == 1 &&
        w.path("name").isTextual() &&
        w.path("requests").isArray() &&
        w.path("requests").size() <= 10000 &&
        w.path("environments").isArray() &&
        w.path("environments").size() <= 100,
      "Invalid workspace version or size"
    );
    if (w.has("extensionPacks")) WorkspacePacks.validate(w.path("extensionPacks"));
    if (w.has("extensions")) Extensions.validate(w.path("extensions"));
    Set<String> ids = new HashSet<>();
    for (JsonNode r : w.path("requests")) {
      validateRequest(r);
      require(ids.add(text(r, "id")), "Duplicate request ID");
    }
    ids.clear();
    for (JsonNode e : w.path("environments")) {
      fields(e, Set.of("id", "name", "values", "color"), "environment");
      require(
        !e.has("color") ||
          Set.of("neutral", "red", "amber", "green", "blue", "violet").contains(text(e, "color")),
        "Invalid environment color"
      );
      require(
        e.isObject() &&
          e.path("id").isTextual() &&
          !text(e, "id").isEmpty() &&
          ids.add(text(e, "id")) &&
          e.path("name").isTextual() &&
          e.path("values").isArray(),
        "Invalid environment"
      );
      for (JsonNode p : e.path("values")) {
        fields(p, Set.of("key", "value", "enabled", "secret"), "environment value");
        require(
          p.path("key").isTextual() &&
            p.path("value").isTextual() &&
            p.path("enabled").isBoolean() &&
            (!p.has("secret") || p.path("secret").isBoolean()),
          "Invalid environment value"
        );
      }
    }
    require(ids.contains(text(w, "selectedEnvironment")), "Selected environment does not exist");
    for (JsonNode r : w.path("requests"))
      require(
        !r.has("environmentId") ||
          (r.path("environmentId").isTextual() && ids.contains(text(r, "environmentId"))),
        "Request environment does not exist"
      );
  }

  static ObjectNode empty() {
    ObjectNode w = obj();
    w.put("version", 1).put("name", "My workspace").put("selectedEnvironment", "local");
    w.set("requests", arr());
    ObjectNode env = obj().put("id", "local").put("name", "Local");
    env.set("values", arr());
    w.set("environments", arr().add(env));
    return w;
  }

  static JsonNode clean(JsonNode w) {
    ObjectNode n = w.deepCopy();
    for (JsonNode env : n.path("environments")) cleanPairs(env.path("values"));
    for (JsonNode r : n.path("requests")) {
      ((ObjectNode) r).putNull("upload");
      if (r.path("auth").isObject()) ((ObjectNode) r.path("auth")).put("secret", "");
      cleanPairs(r.path("params"));
      cleanPairs(r.path("headers"));
      cleanPairs(r.path("form"));
    }
    return n;
  }

  static void cleanPairs(JsonNode pairs) {
    for (JsonNode p : pairs)
      if (p.path("secret").asBoolean() || sensitive(text(p, "key"))) ((ObjectNode) p)
        .put("secret", true)
        .put("value", "");
  }

  static JsonNode redact(JsonNode node) {
    JsonNode n = node.deepCopy();
    if (n.isObject()) {
      Iterator<String> names = n.fieldNames();
      while (names.hasNext()) {
        String k = names.next();
        ((ObjectNode) n).set(
          k,
          sensitive(k) ? M.getNodeFactory().textNode("[redacted]") : redact(n.get(k))
        );
      }
    } else if (n.isArray()) {
      for (int i = 0; i < n.size(); i++) ((ArrayNode) n).set(i, redact(n.get(i)));
    }
    return n;
  }

  static String safeUrl(String s) {
    try {
      URI u = url(s, s.startsWith("ws"));
      return new URI(
        u.getScheme(),
        null,
        u.getHost(),
        u.getPort(),
        u.getPath(),
        null,
        null
      ).toASCIIString();
    } catch (Exception e) {
      return "[Unresolved or invalid URL omitted]";
    }
  }

  static ObjectNode pair(String key, String value) {
    return obj().put("key", key).put("value", value).put("enabled", true).put("secret", false);
  }
}
