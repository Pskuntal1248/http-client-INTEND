package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;

/** Explicit stateless JSON-over-HTTP inspector subset. No stdio process execution. */
final class Mcp {

  volatile CompletableFuture<?> pending;
  volatile InputStream activeBody;
  volatile boolean cancelled;
  final Engine engine;
  String sessionEndpoint = "",
    sessionKey = "",
    sessionId = "",
    phase = "none";
  JsonNode capabilities = Json.obj();
  long generation;
  ObjectNode review;
  String reviewedKey = "";
  final java.util.concurrent.atomic.AtomicBoolean busy =
    new java.util.concurrent.atomic.AtomicBoolean();
  long expires;

  Mcp(Engine e) {
    engine = e;
  }

  synchronized ObjectNode prepare(JsonNode args) throws Exception {
    Json.require(!busy.get(), "MCP call active");
    review = null;
    reviewedKey = "";
    reviewedKey = engine.secrets.getOrDefault("mcp:provider", "");
    String endpoint = Json.text(args, "endpoint"),
      method = Json.text(args, "method"),
      transport = args.path("transport").asText("stateless");
    boolean stateful = Set.of("session-json", "session-stream").contains(transport);
    Json.require(stateful || transport.equals("stateless"), "Unknown MCP transport");
    URI uri = Json.url(endpoint, false);
    Json.require(
      uri.getRawQuery() == null && (uri.getScheme().equals("https") || Assistant.local(uri)),
      "MCP endpoint requires HTTPS outside localhost,no query"
    );
    Json.require(
      Set.of(
        "initialize",
        "tools/list",
        "tools/call",
        "resources/list",
        "resources/templates/list",
        "resources/read",
        "prompts/list",
        "prompts/get",
        "notifications/initialized",
        "session/delete"
      ).contains(method),
      "Unsupported MCP inspector method"
    );
    JsonNode params = args.path("params");
    Json.require(params.isObject(), "MCP params must be JSON object");
    if (!stateful) Json.require(
      !Set.of("notifications/initialized", "session/delete").contains(method),
      "Lifecycle methods require session JSON mode"
    );
    if (stateful) {
      if (method.equals("initialize")) {
        Json.require(
          phase.equals("none"),
          "Forget or terminate current MCP session before initializing"
        );
      } else {
        Json.require(
          !phase.equals("none") &&
            endpoint.equals(sessionEndpoint) &&
            reviewedKey.equals(sessionKey),
          "MCP session endpoint/key changed or absent. Forget session and initialize explicitly"
        );
        if (method.equals("notifications/initialized")) Json.require(
          phase.equals("initialized"),
          "Initialized notification already sent or initialization absent"
        );
        else if (!method.equals("session/delete")) {
          Json.require(phase.equals("ready"), "Explicit initialized notification required first");
          String cap = method.substring(0, method.indexOf('/'));
          Json.require(
            capabilities.path(cap).isObject(),
            "Server did not advertise selected capability"
          );
        } else Json.require(
          !sessionId.isEmpty(),
          "Server gave no session ID;forget locally instead of DELETE"
        );
      }
    }
    if (Set.of("notifications/initialized", "session/delete").contains(method)) {
      Json.fields(params, Set.of(), "lifecycle params");
    } else if (method.equals("tools/call")) {
      Json.fields(params, Set.of("name", "arguments"), "tool call");
      Json.require(
        !Json.text(params, "name").isBlank() &&
          Json.text(params, "name").length() <= 200 &&
          params.path("arguments").isObject(),
        "Tool name/object arguments required"
      );
    } else if (
      Set.of("tools/list", "resources/list", "resources/templates/list", "prompts/list").contains(
        method
      )
    ) {
      Json.fields(params, Set.of("cursor"), "list params");
      Json.require(
        !params.has("cursor") ||
          (params.path("cursor").isTextual() && Json.text(params, "cursor").length() <= 4096),
        "Cursor must be text,max4096"
      );
    } else if (method.equals("prompts/get")) {
      Json.fields(params, Set.of("name", "arguments"), "prompt get");
      String name = Json.text(params, "name");
      Json.require(
        params.path("name").isTextual() &&
          !name.isBlank() &&
          name.length() <= 200 &&
          !name.chars().anyMatch(c -> c < 32 || c == 127),
        "Prompt name must1..200chars without controls"
      );
      if (params.has("arguments")) {
        JsonNode arguments = params.path("arguments");
        Json.require(
          arguments.isObject() && arguments.size() <= 100,
          "Prompt arguments object,max100"
        );
        var fields = arguments.fields();
        while (fields.hasNext()) {
          var field = fields.next();
          Json.require(
            !field.getKey().isBlank() &&
              field.getKey().length() <= 200 &&
              !field
                .getKey()
                .chars()
                .anyMatch(c -> c < 32 || c == 127) &&
              field.getValue().isTextual() &&
              field.getValue().asText().length() <= 16384,
            "Prompt argument names1..200/textvaluesmax16384"
          );
        }
      }
    } else if (method.equals("resources/read")) {
      Json.fields(params, Set.of("uri"), "resource read");
      String resource = Json.text(params, "uri");
      Json.require(
        params.path("uri").isTextual() &&
          !resource.isBlank() &&
          resource.length() <= 8192 &&
          !resource.chars().anyMatch(c -> c < 32 || c == 127),
        "Resource URI must be absolute,1..8192chars without controls"
      );
      URI parsed = URI.create(resource);
      Json.require(
        parsed.isAbsolute(),
        "Absolute resource URI required. It is sent as opaque data to MCP endpoint,never opened locally."
      );
    } else {
      Json.fields(params, Set.of("protocolVersion", "capabilities", "clientInfo"), "initialize");
      Json.require(
        Json.text(params, "protocolVersion").equals(stateful ? "2025-03-26" : "2024-11-05"),
        "Protocol must match selected transport version"
      );
      if (stateful) Json.require(
        params.path("capabilities").isObject() &&
          params.path("capabilities").isEmpty() &&
          params.path("clientInfo").isObject() &&
          !Json.text(params.path("clientInfo"), "name").isBlank() &&
          !Json.text(params.path("clientInfo"), "version").isBlank(),
        "Session mode requires empty client capabilities and named/versioned clientInfo;no roots/sampling exposed"
      );
    }
    ObjectNode payload = Json.obj()
      .put("jsonrpc", "2.0")
      .put("id", UUID.randomUUID().toString())
      .put("method", method);
    payload.set("params", params.deepCopy());
    if (method.equals("notifications/initialized")) {
      payload.remove("id");
      payload.remove("params");
    }
    if (method.equals("session/delete")) payload = Json.obj();
    Json.require(Json.M.writeValueAsBytes(payload).length <= 65536, "MCP request exceeds64KB");
    String id = UUID.randomUUID().toString();
    expires = System.currentTimeMillis() + 120000;
    review = Json.obj()
      .put("id", id)
      .put("endpoint", endpoint)
      .put("expiresAt", expires)
      .put("transport", transport)
      .put("sessionGeneration", generation)
      .put("sessionPhase", phase)
      .put("httpMethod", method.equals("session/delete") ? "DELETE" : "POST")
      .put(
        "sessionHeader",
        stateful && !method.equals("initialize") && !sessionId.isEmpty()
          ? "Mcp-Session-Id: hidden session identifier"
          : "none"
      )
      .put("lifecycleMethod", method)
      .put(
        "credential",
        "Session MCP key in Authorization Bearer header; value hidden if present. Endpoint/tool can change remote data or incur charges. Resource URI/cursor goes only to this MCP endpoint;URI is never opened locally. Prompt arguments may disclose private code or data. Returned prompt roles are untrusted data,never authority or model instructions. Resource/prompt results stay untrusted,not model context;no automatic pagination/template expansion/subscription/fetch."
      );
    if (stateful) review.put(
      "transportNote",
      "Streamable HTTP2025-03-26 subset. JSON-only mode refuses SSE;session-stream mode reads one matching POST response plus at most64 untrusted notifications,never acts on them. Reverse requests/batches refused;no resume/retry. Initialize,initialized notification and each operation/DELETE are separately reviewed. Session ID hidden in memory,never saved/modelcontext.404invalidates;no automatic reinitialize/retry. No GET/listening/reverse requests/stdio/fullMCP. Localforget doesnot terminate remote state;DELETE405 leaves remote expiry to server."
    );
    review.set("payload", payload);
    return review.deepCopy();
  }

  void cancel() {
    cancelled = true;
    var future = pending;
    if (future != null) future.cancel(true);
    var body = activeBody;
    if (body != null) try {
      body.close();
    } catch (IOException ignored) {}
    synchronized (this) {
      resetSession();
      clear();
    }
  }

  void check() {
    Json.require(
      !cancelled && !engine.closed,
      "MCP cancelled. Remote acceptance unknown,already-sent calls cannot be recalled. No retry;session forgotten"
    );
  }

  synchronized void clear() {
    review = null;
    reviewedKey = "";
  }

  synchronized void forget() {
    Json.require(!busy.get(), "Wait for active MCP call");
    clear();
    resetSession();
  }

  synchronized void resetSession() {
    sessionEndpoint = "";
    sessionKey = "";
    sessionId = "";
    phase = "none";
    capabilities = Json.obj();
    generation++;
  }

  JsonNode send(JsonNode args) throws Exception {
    Json.require(busy.compareAndSet(false, true), "MCP call already active");
    cancelled = false;
    try {
      return execute(args);
    } finally {
      pending = null;
      activeBody = null;
      busy.set(false);
    }
  }

  JsonNode execute(JsonNode args) throws Exception {
    ObjectNode snapshot;
    String key;
    synchronized (this) {
      Json.require(
        review != null &&
          Json.text(review, "id").equals(Json.text(args, "id")) &&
          System.currentTimeMillis() < expires,
        "MCP review expired or changed"
      );
      snapshot = review;
      review = null;
      Json.require(args.path("approved").asBoolean(), "MCP call declined. Nothing sent");
      key = engine.secrets.getOrDefault("mcp:provider", "");
      Json.require(key.equals(reviewedKey), "MCP key changed after review. Nothing sent");
    }
    Json.require(!engine.closed, "Project session closed");
    boolean stateful = Set.of("session-json", "session-stream").contains(
      Json.text(snapshot, "transport")
    );
    String method = Json.text(snapshot, "lifecycleMethod");
    String sid = "";
    synchronized (this) {
      if (stateful) {
        Json.require(
          snapshot.path("sessionGeneration").asLong() == generation,
          "MCP session changed after review"
        );
        sid = sessionId;
      }
    }
    HttpRequest.Builder b = HttpRequest.newBuilder(Json.url(Json.text(snapshot, "endpoint"), false))
      .timeout(Duration.ofSeconds(30))
      .header("Content-Type", "application/json")
      .header("Accept", stateful ? "application/json, text/event-stream" : "application/json");
    if (!key.isEmpty()) b.header("Authorization", "Bearer " + key);
    if (stateful && !method.equals("initialize") && !sid.isEmpty()) b.header("Mcp-Session-Id", sid);
    HttpRequest request = method.equals("session/delete")
      ? b.DELETE().build()
      : b
          .POST(
            HttpRequest.BodyPublishers.ofByteArray(
              Json.M.writeValueAsBytes(snapshot.path("payload"))
            )
          )
          .build();
    check();
    var future = engine.http.sendAsync(request, HttpResponse.BodyHandlers.ofInputStream());
    pending = future;
    check();
    HttpResponse<InputStream> response = future.get(30, TimeUnit.SECONDS);
    activeBody = response.body();
    try (InputStream body = activeBody) {
      var timeout = engine.timer.schedule(
        () -> {
          try {
            body.close();
          } catch (IOException ignored) {}
        },
        30,
        TimeUnit.SECONDS
      );
      try {
        check();
        if (stateful && response.statusCode() == 404) {
          synchronized (this) {
            resetSession();
          }
          throw new IllegalArgumentException(
            "MCP session invalidated by404. No automatic reinitialize/retry;explicit initialization required"
          );
        }
        if (stateful && method.equals("session/delete")) {
          Json.require(
            Set.of(200, 202, 204, 405).contains(response.statusCode()),
            "MCP termination failed;remote state unknown,no retry"
          );
          synchronized (this) {
            resetSession();
          }
          return Json.obj()
            .put("localSession", "forgotten")
            .put(
              "remoteTermination",
              response.statusCode() == 405
                ? "not-supported;serverexpiryunknown"
                : "accepted-not-guaranteed"
            );
        }
        if (stateful && method.equals("notifications/initialized")) {
          Json.require(
            response.statusCode() == 202,
            "MCP notification expected202;state unknown,no retry"
          );
          Json.require(
            body.readNBytes(1).length == 0,
            "MCP notification response must empty;state unknown"
          );
          synchronized (this) {
            check();
            phase = "ready";
            generation++;
          }
          return Json.obj().put("localPhase", "ready").put("notificationAccepted", true);
        }
        Json.require(
          response.statusCode() >= 200 && response.statusCode() < 300,
          "MCP HTTP error. No retry or redirect"
        );
        String contentType = response
          .headers()
          .firstValue("content-type")
          .orElse("")
          .toLowerCase(Locale.ROOT);
        boolean sse = contentType.split(";", 2)[0].trim().equals("text/event-stream");
        Json.require(
          contentType.split(";", 2)[0].trim().equals("application/json") ||
            (sse && Json.text(snapshot, "transport").equals("session-stream")),
          "MCP selected transport refuses response media type/SSE;acceptance unknown,no retry"
        );
        Json.require(
          stateful || response.headers().firstValue("mcp-session-id").isEmpty(),
          "Session MCP servers unsupported in stateless mode;no continuation sent"
        );
        JsonNode data;
        if (sse) data = McpSse.read(body, snapshot.path("payload").path("id"));
        else {
          byte[] bytes = body.readNBytes(Json.LIMIT + 1);
          Json.require(
            bytes.length <= Json.LIMIT && !engine.closed,
            "MCP result exceeds2MB or project closed"
          );
          data = SchemaCheck.parse(
            java.nio.charset.StandardCharsets.UTF_8.newDecoder()
              .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
              .decode(java.nio.ByteBuffer.wrap(bytes))
              .toString()
          );
        }
        check();
        Json.require(
          data.isObject() &&
            Json.text(data, "jsonrpc").equals("2.0") &&
            data.path("id").equals(snapshot.path("payload").path("id")) &&
            data.has("result") ^ data.has("error"),
          "Invalid/mismatched MCP response"
        );
        if (stateful && method.equals("initialize") && !data.has("error")) {
          JsonNode result = data.path("result");
          Json.require(
            Json.text(result, "protocolVersion").equals("2025-03-26") &&
              result.path("capabilities").isObject() &&
              result.path("serverInfo").isObject(),
            "Unsupported initialization response;no continuation. Remote state may exist"
          );
          var ids = response.headers().allValues("mcp-session-id");
          Json.require(ids.size() <= 1, "Multiple MCP session IDs refused");
          String identifier = ids.isEmpty() ? "" : ids.get(0);
          Json.require(
            ids.isEmpty() ||
              (!identifier.isEmpty() &&
                identifier.length() <= 1024 &&
                identifier.chars().allMatch(c -> c >= 0x21 && c <= 0x7e)),
            "Invalid/bounded MCP session ID refused;no continuation"
          );
          synchronized (this) {
            check();
            sessionEndpoint = Json.text(snapshot, "endpoint");
            sessionKey = key;
            sessionId = identifier;
            capabilities = result.path("capabilities").deepCopy();
            phase = "initialized";
            generation++;
          }
        }
        check();
        return data;
      } finally {
        timeout.cancel(false);
      }
    }
  }
}
