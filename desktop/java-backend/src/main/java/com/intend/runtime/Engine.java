package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

final class Engine implements AutoCloseable {

  static {
    // JDK properties must precede HttpClient/MultiExchange class initialization.
    System.setProperty("jdk.httpclient.redirects.retrylimit", "1");
    System.setProperty("jdk.httpclient.disableRetryConnect", "true");
    System.setProperty("jdk.httpclient.enableAllMethodRetry", "false");
  }

  final String comparisonSalt = UUID.randomUUID().toString();
  final ClientCertificate clientCertificates = new ClientCertificate();
  final Store store;
  final SessionCookies cookies = new SessionCookies();
  final ConcurrentMap<String, String> secrets = new ConcurrentHashMap<>();
  final LinkedHashMap<String, Run> runs = new LinkedHashMap<>();
  final ExecutorService workers = Executors.newCachedThreadPool(r -> {
    Thread t = new Thread(r, "intend-request");
    t.setDaemon(true);
    return t;
  });
  final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor(r -> {
    Thread t = new Thread(r, "intend-timeout");
    t.setDaemon(true);
    return t;
  });
  final HttpClient http = HttpClient.newBuilder()
    .connectTimeout(Duration.ofSeconds(10))
    .followRedirects(HttpClient.Redirect.NEVER)
    .build();
  final Map<String, HttpClient> proxies = new LinkedHashMap<>();

  synchronized HttpClient transport(JsonNode request) {
    if (request.path("useClientCertificate").asBoolean()) return clientCertificates.transport(
      request
    );
    String proxy = Json.text(request, "proxyUrl");
    if (proxy.isBlank()) return http;
    HttpClient client = proxies.get(proxy);
    if (client != null) return client;
    Json.require(proxies.size() < 8, "Session proxy limit8; clear session first");
    URI uri = Json.url(proxy, false);
    client = HttpClient.newBuilder()
      .executor(workers)
      .connectTimeout(Duration.ofSeconds(10))
      .followRedirects(HttpClient.Redirect.NEVER)
      .proxy(
        new ProxySelector() {
          public List<Proxy> select(URI destination) {
            return List.of(
              new Proxy(Proxy.Type.HTTP, new InetSocketAddress(uri.getHost(), uri.getPort()))
            );
          }

          public void connectFailed(URI u, java.net.SocketAddress a, IOException error) {}
        }
      )
      .build();
    proxies.put(proxy, client);
    return client;
  }

  final MqttSubscribe subscription;
  final PkceOAuth pkce;
  final SocketIoInspector socketio;
  final GrpcInspector grpc;
  final DeviceOAuth device;
  final Assistant assistant;
  final MqttInspector mqtt;
  final Mcp mcp;
  final Benchmark benchmark;
  final RunnerContracts runnerContracts = new RunnerContracts(this);
  final WorkflowRun workflow = new WorkflowRun(this);
  final PrivateImport privateImport = new PrivateImport(this);
  final AtomicBoolean tokenBusy = new AtomicBoolean();
  volatile boolean closed;

  Engine(Store store) {
    this.store = store;
    subscription = new MqttSubscribe(this);
    pkce = new PkceOAuth(this);
    socketio = new SocketIoInspector(this);
    grpc = new GrpcInspector(this);
    device = new DeviceOAuth(this);
    assistant = new Assistant(this);
    mqtt = new MqttInspector(this);
    mcp = new Mcp(this);
    benchmark = new Benchmark(this);
  }

  final class Run {

    final String id = UUID.randomUUID().toString();
    final String originalMethod, originalProtocol;
    final String originalRequestHash;
    final ObjectNode value;
    final AtomicBoolean cancelled = new AtomicBoolean();
    boolean retainReproduction, dryRun;
    ObjectNode reproduction;
    volatile String configurationFingerprint = "";
    volatile URI target;
    volatile Future<?> task;
    volatile InputStream stream;
    volatile WebSocket socket;
    volatile CompletableFuture<?> connect;
    ScheduledFuture<?> deadline;
    volatile SocketIoSession socketio;
    volatile MqttSession mqtt;
    volatile GrpcSession grpc;

    Run(JsonNode request) {
      originalRequestHash = RunnerContracts.hash(request);
      originalMethod = Json.text(request, "method");
      originalProtocol = Json.text(request, "protocol");
      value = Json.obj()
        .put("id", id)
        .put("requestId", Json.text(request, "id"))
        .put("requestName", Json.text(request, "name"))
        .put("startedAt", System.currentTimeMillis())
        .put("state", "connecting")
        .put("status", 0)
        .put("body", "")
        .put("elapsedMs", 0)
        .put("bytes", 0)
        .put("error", "");
      value.set("events", Json.arr());
      value.set("headers", Json.arr());
      value.set("tests", Json.arr());
      value.set("warnings", Json.arr());
    }

    synchronized ObjectNode snapshot() {
      return value.deepCopy();
    }

    synchronized boolean active() {
      return Set.of("connecting", "running").contains(value.path("state").asText());
    }

    synchronized void event(String s) {
      check();
      int size = s.getBytes(StandardCharsets.UTF_8).length;
      Json.require(
        value.path("bytes").asInt() + size <= Json.LIMIT,
        "Stream exceeds 2 MB preview limit"
      );
      Json.require(value.path("events").size() < 2000, "Event limit reached (2000)");
      value.put("bytes", value.path("bytes").asInt() + size);
      ((ArrayNode) value.path("events")).add(s);
    }

    void check() {
      if (
        cancelled.get() || closed || Thread.currentThread().isInterrupted()
      ) throw new CancellationException("Cancelled by user");
    }

    void cancel(String reason) {
      terminate(reason, "cancelled");
    }

    synchronized void terminate(String reason, String state) {
      if (!active()) return;
      cancelled.set(true);
      reproduction = null;
      value.put("state", state).put("error", reason);
      if (connect != null) connect.cancel(true);
      if (socket != null) socket.abort();
      if (stream != null) try {
        stream.close();
      } catch (IOException ignored) {}
      if (socketio != null) socketio.cancel();
      if (mqtt != null) mqtt.cancel();
      if (grpc != null) grpc.cancel();
      if (task != null && mqtt == null) task.cancel(true);
      if (deadline != null) deadline.cancel(false);
    }
  }

  synchronized String startRetained(JsonNode request, JsonNode env, JsonNode extensions) {
    return startInternal(request, env, extensions, false, false, true);
  }

  synchronized String start(JsonNode request, JsonNode env) {
    return start(request, env, Json.arr());
  }

  synchronized String start(JsonNode request, JsonNode env, JsonNode extensions) {
    return startInternal(request, env, extensions, false, false);
  }

  synchronized String startBenchmark(JsonNode request, JsonNode env) {
    Json.require(benchmark.busy.get(), "Benchmark is not active");
    return startInternal(request, env, Json.arr(), true, false);
  }

  synchronized String startWorkflow(JsonNode request, JsonNode env) {
    return startInternal(request, env, Json.arr(), false, true);
  }

  private synchronized String startInternal(
    JsonNode request,
    JsonNode env,
    JsonNode extensions,
    boolean benchmarkAttempt,
    boolean resolvedFolder
  ) {
    return startInternal(request, env, extensions, benchmarkAttempt, resolvedFolder, false);
  }

  private synchronized String startInternal(
    JsonNode request,
    JsonNode env,
    JsonNode extensions,
    boolean benchmarkAttempt,
    boolean resolvedFolder,
    boolean retain
  ) {
    if (retain) Reproduction.validate(request);
    try {
      OsKeychain.enforce(request, secrets);
    } catch (Exception error) {
      throw new IllegalArgumentException(error.getMessage());
    }
    Extensions.validate(extensions);
    JsonNode extensionSnapshot = extensions.deepCopy();
    prune();
    Json.require(!closed, "Session closed");
    Json.validateRequest(request);
    Json.require(
      !Json.text(request, "protocol").equals("ai"),
      "AI requests require exact model review,not generic network sends"
    );
    Json.require(env.isObject() && env.path("values").isArray(), "Invalid environment");
    Json.require(
      runs.values().stream().filter(Run::active).count() < 8,
      "Eight sessions already active"
    );
    Json.require(
      benchmarkAttempt ||
        runs
          .values()
          .stream()
          .noneMatch(
            r -> r.active() && Json.text(r.value, "requestId").equals(Json.text(request, "id"))
          ),
      "Request already active; stop it first"
    );
    if (runs.size() >= 100) {
      var it = runs.entrySet().iterator();
      while (it.hasNext())
        if (!it.next().getValue().active()) {
          it.remove();
          break;
        }
    }
    JsonNode req = request.deepCopy(),
      environment;
    try {
      environment = resolvedFolder
        ? env.deepCopy()
        : FolderVariables.environment(store, request, env);
    } catch (Exception error) {
      throw new IllegalArgumentException(
        "Saved folder variables could not be resolved. Inspect folder path/values before sending."
      );
    }
    Run r = new Run(request);
    r.retainReproduction = retain;
    runs.put(r.id, r);
    Map<String, String> secretSnapshot = new HashMap<>(secrets);
    r.configurationFingerprint = configurationFingerprint(
      req,
      environment,
      secretSnapshot,
      extensionSnapshot
    );
    long timeout = request
      .path("timeoutMs")
      .asLong(Set.of("http", "graphql").contains(Json.text(request, "protocol")) ? 30000 : 300000);
    r.deadline = timer.schedule(
      () ->
        r.terminate(
          "Overall request timeout reached (" + timeout + " ms). No retry performed.",
          "error"
        ),
      timeout,
      TimeUnit.MILLISECONDS
    );
    r.task = workers.submit(() -> {
      long start = System.nanoTime();
      try {
        execute(r, req, environment, secretSnapshot, extensionSnapshot);
        synchronized (r) {
          if (!r.cancelled.get()) r.value.put("state", "complete");
        }
      } catch (Exception e) {
        synchronized (r) {
          if (!r.cancelled.get()) {
            r.reproduction = null;
            r.value.put("state", "error").put("error", safeError(e));
          }
        }
      } finally {
        synchronized (r) {
          r.value.put("elapsedMs", TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start));
          if (r.deadline != null) r.deadline.cancel(false);
        }
        if (r.stream != null) try {
          r.stream.close();
        } catch (IOException ignored) {}
        prune();
      }
    });
    return r.id;
  }

  synchronized ObjectNode collectionPreflight(
    JsonNode request,
    JsonNode env,
    JsonNode extensions
  ) throws Exception {
    Json.validateRequest(request);
    Reproduction.validate(request);
    Extensions.validate(extensions);
    JsonNode resolved = FolderVariables.environment(store, request, env);
    Run r = new Run(request);
    r.dryRun = true;
    r.retainReproduction = true;
    execute(r, request, resolved, new HashMap<>(secrets), extensions);
    return r.reproduction
      .deepCopy()
      .put(
        "configurationFingerprint",
        configurationFingerprint(request, resolved, new HashMap<>(secrets), extensions)
      );
  }

  String configurationFingerprint(
    JsonNode request,
    JsonNode environment,
    Map<String, String> credentials
  ) {
    return configurationFingerprint(request, environment, credentials, Json.arr());
  }

  String configurationFingerprint(
    JsonNode request,
    JsonNode environment,
    Map<String, String> credentials,
    JsonNode extensions
  ) {
    try {
      ObjectNode data = Json.obj().put("salt", comparisonSalt);
      data.set("request", request);
      data.set("environment", environment);
      ObjectNode selected = Json.obj();
      new TreeMap<>(credentials).forEach((key, value) -> {
        if (
          key.startsWith("request:" + Json.text(request, "id") + ":") ||
          key.startsWith("env:" + Json.text(environment, "id") + ":") ||
          key.startsWith("capture:")
        ) selected.put(key, value);
      });
      data.set("sessionValues", selected);
      data.set("extensions", extensions);
      return java.util.HexFormat.of().formatHex(
        java.security.MessageDigest.getInstance("SHA-256").digest(Json.M.writeValueAsBytes(data))
      );
    } catch (Exception error) {
      throw new IllegalArgumentException("Could not bind comparison configuration");
    }
  }

  static final long RETAINED_BYTES = 8L * 1024 * 1024;

  synchronized void prune() {
    long bytes = 0;
    for (Run r : runs.values())
      if (!r.active()) bytes +=
        r.value.path("bytes").asLong() +
        r.value.path("grpcMetadataBytes").asLong() +
        r.value.path("imagePreview").asText().length() * 2L +
        (r.reproduction == null ? 0 : r.reproduction.toString().length() * 2L);
    var entries = runs.entrySet().iterator();
    while (bytes > RETAINED_BYTES && entries.hasNext()) {
      Run r = entries.next().getValue();
      if (!r.active()) {
        bytes -=
          r.value.path("bytes").asLong() +
          r.value.path("grpcMetadataBytes").asLong() +
          r.value.path("imagePreview").asText().length() * 2L +
          (r.reproduction == null ? 0 : r.reproduction.toString().length() * 2L);
        entries.remove();
      }
    }
  }

  synchronized Run run(String id) {
    Run r = runs.get(id);
    Json.require(r != null, "Unknown session");
    return r;
  }

  void send(String id, String message) {
    Json.require(message.getBytes(StandardCharsets.UTF_8).length <= 65536, "Message exceeds 64 KB");
    Run r = run(id);
    if (r.grpc != null) {
      try {
        r.grpc.send(message);
      } catch (IllegalArgumentException e) {
        throw e;
      } catch (Exception e) {
        throw new IllegalArgumentException(
          "Interactive gRPC send failed. Delivery unknown;no retry."
        );
      }
      return;
    }
    synchronized (r) {
      if (r.mqtt != null) {
        r.mqtt.publish(message);
        return;
      }
      if (r.socketio != null) {
        try {
          r.socketio.emit(message);
        } catch (Exception e) {
          throw new IllegalArgumentException("Socket.IO emit rejected: " + e.getMessage());
        }
        return;
      }
    }
    WebSocket socket;
    synchronized (r) {
      Json.require(r.active() && r.socket != null, "No connected WebSocket");
      socket = r.socket;
    }
    socket.sendText(message, true).orTimeout(15, TimeUnit.SECONDS).join();
    r.event("> " + message);
  }

  void execute(
    Run run,
    JsonNode r,
    JsonNode env,
    Map<String, String> ss,
    JsonNode extensions
  ) throws Exception {
    Map<String, String> vars = new LinkedHashMap<>();
    ss.forEach((k, v) -> {
      if (k.startsWith("capture:")) vars.put(k.substring(8), v);
    });
    vars.putAll(TemplateValues.fresh());
    for (JsonNode p : env.path("values"))
      if (p.path("enabled").asBoolean(true)) {
        String key = Json.text(p, "key");
        String v =
          p.path("secret").asBoolean() || Json.sensitive(key)
            ? ss.getOrDefault("env:" + Json.text(env, "id") + ":" + key, "")
            : Json.text(p, "value");
        Json.require(
          !(p.path("secret").asBoolean() || Json.sensitive(key)) || !v.isEmpty(),
          "Enter session secret for environment variable " + key
        );
        vars.put(key, v);
      }
    Extensions.tags(extensions, vars);
    if (Json.text(r, "protocol").equals("socketio")) {
      run.socketio = new SocketIoSession(run);
      run.socketio.execute(r, vars, ss);
      return;
    }
    if (Json.text(r, "protocol").equals("grpc")) {
      run.grpc = new GrpcSession(this, run);
      run.grpc.execute(r, vars, ss);
      return;
    }
    if (Json.text(r, "protocol").equals("mqtt")) {
      run.mqtt = new MqttSession(run);
      run.mqtt.execute(r, vars, ss);
      return;
    }
    boolean ws = Json.text(r, "protocol").equals("websocket");
    URI uri = Json.url(Json.interpolate(Json.text(r, "url"), vars), ws);
    String address = uri.toASCIIString();
    for (JsonNode p : r.path("params"))
      if (p.path("enabled").asBoolean() && !Json.text(p, "key").isEmpty()) {
        String key = Json.text(p, "key"),
          v = pairValue(p, ss, "request:" + Json.text(r, "id") + ":param:" + key, vars);
        address += (address.contains("?") ? "&" : "?") + encode(key) + "=" + encode(v);
        Json.require(address.length() <= 8192, "Expanded URL exceeds 8192 characters");
      }
    uri = Json.url(address, ws);
    run.target = uri;
    int headerBytes = 0;
    Map<String, String> headers = new LinkedHashMap<>();
    for (JsonNode p : r.path("headers"))
      if (p.path("enabled").asBoolean() && !Json.text(p, "key").isEmpty()) {
        String key = Json.text(p, "key");
        Json.require(key.matches("[!#$%&'*+.^_`|~0-9A-Za-z-]+"), "Invalid header name");
        String v = pairValue(p, ss, "request:" + Json.text(r, "id") + ":header:" + key, vars);
        Json.require(!v.contains("\r") && !v.contains("\n"), "Invalid header value");
        int rowBytes =
          key.getBytes(StandardCharsets.UTF_8).length + v.getBytes(StandardCharsets.UTF_8).length;
        Json.require(rowBytes <= 65536, "Expanded header exceeds 64 KB");
        headerBytes += rowBytes;
        Json.require(headerBytes <= 256 * 1024, "Expanded headers exceed 256 KB");
        headers.put(key.toLowerCase(Locale.ROOT), v);
      }
    if (r.path("useSessionCookies").asBoolean()) {
      Json.require(Json.text(r, "protocol").equals("http"), "Session cookies support HTTP only");
      Json.require(
        !headers.containsKey("cookie"),
        "Explicit Cookie header conflicts with session jar"
      );
      String cookie = cookies.header(uri);
      if (!cookie.isEmpty()) headers.put("cookie", cookie);
    }
    String auth = Json.text(r.path("auth"), "kind");
    if (auth.equals("plugin")) {
      Json.require(
        Set.of("http", "graphql").contains(Json.text(r, "protocol")),
        "Auth extensions support HTTP/GraphQL only"
      );
      Extensions.auth(
        extensions,
        Json.text(r.path("auth"), "pluginId"),
        ss.getOrDefault("request:" + Json.text(r, "id") + ":auth", ""),
        vars,
        headers
      );
    }
    if (auth.equals("digest")) {
      Json.require(
        !headers.containsKey("authorization"),
        "Digest conflicts with Authorization header"
      );
      Json.require(
        !ss.getOrDefault("request:" + Json.text(r, "id") + ":auth", "").isEmpty(),
        "Enter Digest password for this session"
      );
    }
    if (auth.equals("oauth2")) {
      String expiry = ss.getOrDefault("request:" + Json.text(r, "id") + ":authExpires", "");
      if (!expiry.isBlank()) Json.require(
        System.currentTimeMillis() < Long.parseLong(expiry),
        "OAuth token expired. Explicitly get a new token before sending."
      );
    }
    if (
      !auth.isEmpty() &&
      !auth.equals("none") &&
      !auth.equals("awsSigV4") &&
      !auth.equals("digest") &&
      !auth.equals("plugin")
    ) {
      String v = ss.getOrDefault("request:" + Json.text(r, "id") + ":auth", "");
      Json.require(!v.isEmpty(), "Enter authentication secret for this session");
      String authHeader = "authorization";
      if (auth.equals("apiKey")) {
        String custom = Json.text(r.path("auth"), "headerName");
        authHeader = custom.isBlank() ? "x-api-key" : custom.toLowerCase(Locale.ROOT);
        Json.require(
          authHeader.length() <= 200 &&
            authHeader.matches("[!#$%&'*+.^_`|~0-9a-z-]+") &&
            !Set.of("host", "content-length", "connection", "expect", "upgrade").contains(
              authHeader
            ),
          "Invalid API-key header name"
        );
      }
      Json.require(
        !v.contains("\r") && !v.contains("\n"),
        "Invalid authentication secret header value"
      );
      headers.put(
        authHeader,
        switch (auth) {
          case "jwt" -> "Bearer " +
            Jwt.sign(Json.interpolate(Json.text(r.path("auth"), "claims"), vars), v);
          case "oauth2", "bearer" -> "Bearer " + v;
          case "basic" -> "Basic " +
            Base64.getEncoder().encodeToString(
              (Json.text(r.path("auth"), "username") + ":" + v).getBytes(StandardCharsets.UTF_8)
            );
          default -> v;
        }
      );
    }
    run.check();
    synchronized (run) {
      run.value.put("state", "running");
    }
    if (ws) {
      websocket(run, uri, headers);
      return;
    }
    String protocol = Json.text(r, "protocol"),
      body = Set.of("urlencoded", "multipart").contains(Json.text(r, "bodyMode"))
        ? ""
        : Json.interpolate(Json.text(r, "body"), vars),
      method = protocol.equals("graphql")
        ? "POST"
        : protocol.equals("sse")
          ? "GET"
          : Json.text(r, "method");
    byte[] payload = body.getBytes(StandardCharsets.UTF_8);
    if (Json.text(r, "bodyMode").equals("urlencoded")) {
      Json.require(
        protocol.equals("http") &&
          !r.path("upload").isObject() &&
          !r.path("jsonComments").asBoolean(),
        "URL-encoded form supports HTTP only without file/JSON comment mode"
      );
      StringBuilder form = new StringBuilder();
      for (JsonNode row : r.path("form"))
        if (row.path("enabled").asBoolean()) {
          String key = Json.text(row, "key");
          String val = pairValue(row, ss, "request:" + Json.text(r, "id") + ":form:" + key, vars);
          if (form.length() > 0) form.append("&");
          form
            .append(URLEncoder.encode(Json.interpolate(key, vars), StandardCharsets.UTF_8))
            .append("=")
            .append(URLEncoder.encode(val, StandardCharsets.UTF_8));
          Json.require(form.length() <= Json.LIMIT, "Encoded form exceeds2MB");
        }
      payload = form.toString().getBytes(StandardCharsets.UTF_8);
      headers.put("content-type", "application/x-www-form-urlencoded");
    }
    if (r.path("jsonComments").asBoolean()) {
      Json.require(
        protocol.equals("http") && !r.path("upload").isObject(),
        "JSON comment mode supports raw HTTP JSON bodies only"
      );
      try {
        JsonNode parsed = Json.M.reader()
          .with(com.fasterxml.jackson.core.json.JsonReadFeature.ALLOW_JAVA_COMMENTS.mappedFeature())
          .readTree(body);
        Json.require(parsed != null, "JSON comment body is empty");
        payload = Json.M.writeValueAsBytes(parsed);
        headers.putIfAbsent("content-type", "application/json");
      } catch (IOException invalid) {
        throw new IllegalArgumentException(
          "JSON comment body is invalid. No request sent. Only // and /* */ comments are supported; trailing commas reject."
        );
      }
    }
    if (protocol.equals("graphql")) {
      JsonNode variables = Json.parse(
        Json.text(r, "variables").isBlank() ? "{}" : Json.text(r, "variables")
      );
      Json.require(variables.isObject(), "GraphQL variables must be an object");
      ObjectNode gql = Json.obj().put("query", body);
      gql.set("variables", VariableTemplates.expand(variables, vars));
      String operation = Json.text(r, "operationName");
      if (!operation.isBlank()) {
        Json.require(operation.matches("[_A-Za-z][_0-9A-Za-z]*"), "Invalid GraphQL operation name");
        gql.put("operationName", operation);
      }
      payload = Json.M.writeValueAsBytes(gql);
      headers.put("content-type", "application/json");
    } else if (r.path("upload").isObject() || Json.text(r, "bodyMode").equals("multipart")) {
      Json.require(
        protocol.equals("http") && !r.path("jsonComments").asBoolean(),
        "Multipart needs HTTP without JSON comment mode"
      );
      String boundary = "INTEND" + UUID.randomUUID().toString().replace("-", "");
      payload = Multipart.encode(r, body, ss, vars, boundary);
      headers.put("content-type", "multipart/form-data; boundary=" + boundary);
    } else if (
      !Json.text(r, "bodyMode").equals("urlencoded") &&
      !body.isEmpty() &&
      !headers.containsKey("content-type")
    ) {
      try {
        Json.parse(body);
        headers.put("content-type", "application/json");
      } catch (IOException ignored) {}
    }
    if (auth.equals("awsSigV4")) {
      Json.require(
        protocol.equals("http") &&
          Set.of("", "raw").contains(Json.text(r, "bodyMode")) &&
          !r.path("upload").isObject() &&
          !r.path("jsonComments").asBoolean(),
        "AWS subset supports raw HTTP only"
      );
      AwsSigV4.sign(
        uri,
        method,
        payload,
        headers,
        Json.text(r.path("auth"), "username"),
        ss.getOrDefault("request:" + Json.text(r, "id") + ":auth", ""),
        Json.text(r.path("auth"), "region"),
        Json.text(r.path("auth"), "service"),
        ss.getOrDefault("request:" + Json.text(r, "id") + ":awsSessionToken", ""),
        java.time.Instant.now()
      );
    }
    if (protocol.equals("sse")) headers.put("accept", "text/event-stream");
    long headerTimeout = r.path("headerTimeoutMs").asLong(30000);
    HttpClient transport = transport(r);
    HttpRequest.Builder b = HttpRequest.newBuilder(uri).timeout(Duration.ofMillis(headerTimeout));
    headers.forEach(b::header);
    b.method(
      method,
      protocol.equals("sse") || payload.length == 0
        ? HttpRequest.BodyPublishers.noBody()
        : HttpRequest.BodyPublishers.ofByteArray(payload)
    );
    if (run.retainReproduction) synchronized (run) {
      run.reproduction = Reproduction.capture(uri, method, headers, payload);
    }
    if (run.dryRun) return;
    long started = System.nanoTime();
    CompletableFuture<HttpResponse<InputStream>> pending = transport.sendAsync(
      b.build(),
      HttpResponse.BodyHandlers.ofInputStream()
    );
    run.connect = pending;
    HttpResponse<InputStream> response = awaitHeaders(pending, headerTimeout);
    run.check();
    run.stream = response.body();
    if (auth.equals("digest") && response.statusCode() == 401) {
      Json.require(
        !headers.containsKey("authorization"),
        "Digest conflicts with Authorization header"
      );
      List<String> challenges = response.headers().allValues("www-authenticate");
      Json.require(challenges.size() == 1, "Digest subset requires one challenge");
      String challenge = challenges.get(0);
      String password = ss.getOrDefault("request:" + Json.text(r, "id") + ":auth", "");
      Json.require(!password.isEmpty(), "Enter Digest password for this session");
      String authorization = DigestAuth.authorization(
        challenge,
        method,
        uri,
        Json.text(r.path("auth"), "username"),
        password,
        UUID.randomUUID().toString().replace("-", "")
      );
      response.body().close();
      run.check();
      HttpRequest.Builder retry = HttpRequest.newBuilder(uri).timeout(
        Duration.ofMillis(headerTimeout)
      );
      headers.forEach(retry::header);
      retry
        .header("Authorization", authorization)
        .method(
          method,
          payload.length == 0
            ? HttpRequest.BodyPublishers.noBody()
            : HttpRequest.BodyPublishers.ofByteArray(payload)
        );
      pending = transport.sendAsync(retry.build(), HttpResponse.BodyHandlers.ofInputStream());
      run.connect = pending;
      response = awaitHeaders(pending, headerTimeout);
      run.check();
      run.stream = response.body();
      synchronized (run) {
        ((ArrayNode) run.value.path("warnings")).add(
          "Explicit Digest mode made one unauthenticated challenge request and one authenticated request. No further retry or nonce cache."
        );
      }
    }
    ArrayNode rh = Json.arr();
    response
      .headers()
      .map()
      .forEach((k, vs) -> vs.forEach(v -> rh.add(Json.pair(k, v))));
    synchronized (run) {
      run.value.put("status", response.statusCode());
      run.value.set("headers", rh);
    }
    boolean sse = protocol.equals("sse");
    if (sse) Json.require(
      response.statusCode() == 200 &&
        response.headers().firstValue("content-type").orElse("").startsWith("text/event-stream"),
      "Expected HTTP 200 text/event-stream"
    );
    IdleWatch idle = new IdleWatch(timer, sse ? 60_000 : 30_000, () -> {
      try {
        run.stream.close();
      } catch (IOException ignored) {}
    });
    try {
      if (sse) {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        for (int c; (c = run.stream.read()) != -1; ) {
          run.check();
          idle.progress();
          line.write(c);
          Json.require(line.size() <= 65536, "SSE line exceeds 64 KB");
          if (c == 10) {
            run.event(line.toString(StandardCharsets.UTF_8));
            line.reset();
          }
        }
        if (line.size() > 0) run.event(line.toString(StandardCharsets.UTF_8));
      } else {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        for (int n; (n = run.stream.read(buffer)) != -1; ) {
          run.check();
          idle.progress();
          Json.require(out.size() + n <= Json.LIMIT, "Response exceeds 2 MB preview limit");
          out.write(buffer, 0, n);
        }
        String result = out.toString(StandardCharsets.UTF_8);
        synchronized (run) {
          run.value.put("body", result).put("bytes", out.size());
          String mime = response.headers().firstValue("content-type").orElse("")
            .split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
          if (out.size() > 0 && out.size() <= 1024 * 1024 &&
            Set.of("image/png", "image/jpeg").contains(mime)) {
            run.value.put("imagePreview", "data:" + mime + ";base64," +
              Base64.getEncoder().encodeToString(out.toByteArray()));
          }
          run.value.set(
            "tests",
            evaluate(
              r.path("assertions"),
              response.statusCode(),
              result,
              TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started),
              rh
            )
          );
        }
        capture(run, r, result);
      }
    } finally {
      idle.close();
      if (idle.timedOut.get() && !run.cancelled.get()) throw new IllegalArgumentException(
        "Response idle timeout: no received bytes for " +
          (sse ? 60 : 30) +
          " seconds. No retry performed."
      );
    }
  }

  static HttpResponse<InputStream> awaitHeaders(
    CompletableFuture<HttpResponse<InputStream>> pending,
    long milliseconds
  ) throws Exception {
    try {
      return pending.get(milliseconds, TimeUnit.MILLISECONDS);
    } catch (TimeoutException error) {
      pending.cancel(true);
      throw new IllegalArgumentException(
        "Response header timeout reached (" + milliseconds + " ms). No automatic retry performed."
      );
    } catch (ExecutionException error) {
      if (error.getCause() instanceof HttpTimeoutException) throw new IllegalArgumentException(
        "Response header timeout reached (" + milliseconds + " ms). No automatic retry performed."
      );
      throw error;
    }
  }

  static String pairValue(JsonNode p, Map<String, String> ss, String sk, Map<String, String> vars) {
    boolean secret = p.path("secret").asBoolean() || Json.sensitive(Json.text(p, "key"));
    String v = secret ? ss.getOrDefault(sk, "") : Json.interpolate(Json.text(p, "value"), vars);
    Json.require(!secret || !v.isEmpty(), "Enter session secret for " + Json.text(p, "key"));
    return v;
  }

  synchronized void capture(Run run, JsonNode request, String body) {
    if (closed || run.cancelled.get()) return;
    for (JsonNode cap : request.path("captures"))
      if (cap.path("enabled").asBoolean()) try {
        JsonNode value = Json.parse(body).at(Json.text(cap, "value"));
        Json.require(!value.isMissingNode(), "missing");
        String key = Json.text(cap, "key"),
          captured = Json.text(value);
        Json.require(key.length() <= 492 && captured.length() <= 65536, "limit");
        secrets.put("capture:" + key, captured);
      } catch (IOException | IllegalArgumentException rejected) {
        synchronized (run) {
          ((ArrayNode) run.value.path("warnings")).add(
            "A response capture was skipped: invalid JSON/JSON Pointer, missing value, or session secret limit (492-character name / 65,536-character value). No rejected value was stored."
          );
        }
      }
  }

  static String encode(String s) {
    return URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20");
  }

  void websocket(Run run, URI uri, Map<String, String> headers) throws Exception {
    CompletableFuture<Void> done = new CompletableFuture<>();
    WebSocket.Builder b = http.newWebSocketBuilder().connectTimeout(Duration.ofSeconds(15));
    headers.forEach(b::header);
    CompletableFuture<WebSocket> pending = b.buildAsync(
      uri,
      new WebSocket.Listener() {
        BoundedText text = new BoundedText();
        int binary;

        public void onOpen(WebSocket ws) {
          run.socket = ws;
          synchronized (run) {
            run.value.put("status", 101);
          }
          try {
            run.event("Connected");
            ws.request(1);
          } catch (Exception e) {
            done.completeExceptionally(e);
            ws.abort();
          }
        }

        public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
          try {
            run.check();
            text.append(data);
            if (last) {
              run.event(text.toString());
              text.clear();
            }
            ws.request(1);
          } catch (Exception e) {
            done.completeExceptionally(e);
            ws.abort();
          }
          return null;
        }

        public CompletionStage<?> onBinary(WebSocket ws, java.nio.ByteBuffer data, boolean last) {
          try {
            run.check();
            binary += data.remaining();
            synchronized (run) {
              Json.require(
                run.value.path("bytes").asInt() + binary <= Json.LIMIT,
                "Binary preview limit reached"
              );
            }
            if (last) {
              synchronized (run) {
                run.value.put("bytes", run.value.path("bytes").asInt() + binary);
              }
              run.event("[binary: " + binary + " bytes]");
              binary = 0;
            }
            ws.request(1);
          } catch (Exception e) {
            done.completeExceptionally(e);
            ws.abort();
          }
          return null;
        }

        public CompletionStage<?> onClose(WebSocket ws, int code, String reason) {
          try {
            run.event("Closed: " + code);
          } catch (Exception ignored) {}
          done.complete(null);
          return null;
        }

        public void onError(WebSocket ws, Throwable e) {
          done.completeExceptionally(e);
        }
      }
    );
    run.connect = pending;
    run.socket = pending.get(15, TimeUnit.SECONDS);
    try {
      done.get(300, TimeUnit.SECONDS);
    } finally {
      run.socket.abort();
    }
  }

  static ArrayNode evaluate(JsonNode assertions, int status, String body, long elapsed) {
    return evaluate(assertions, status, body, elapsed, Json.arr());
  }

  static ArrayNode evaluate(
    JsonNode assertions,
    int status,
    String body,
    long elapsed,
    JsonNode headers
  ) {
    ArrayNode out = Json.arr();
    JsonNode parsed = null;
    boolean parseAttempted = false;
    for (JsonNode a : assertions) {
      if (Json.text(a, "operator").equals("jsonpathEquals")) {
        ObjectNode row = a.deepCopy();
        try {
          String expected = Json.text(a, "expected");
          Json.require(
            expected.getBytes(StandardCharsets.UTF_8).length <= 65536,
            "Expected array bound64KB"
          );
          JsonNode wanted = SchemaCheck.parse(expected);
          Json.require(
            wanted.isArray() && wanted.size() <= 1000,
            "Expected ordered JSON array required"
          );
          JsonNode selected = ResponseQuery.inspect(body, "jsonpath", Json.text(a, "target"));
          JsonNode actual = SchemaCheck.parse(Json.text(selected, "output"));
          boolean equal = JsonPathAssertion.equal(wanted, actual, 0, new int[1]);
          row.put("passed", equal);
          row.set(
            "assertionResult",
            Json.obj()
              .put("state", equal ? "passed" : "violated")
              .put("code", equal ? "ordered selections equal" : "ordered selections differ")
          );
        } catch (Exception error) {
          row.put("passed", false);
          row.set(
            "assertionResult",
            Json.obj()
              .put("state", "incomplete")
              .put("code", "JSONPath/response/expected array invalid or exceeds supported bounds")
          );
        }
        out.add(row);
        continue;
      }
      if (Json.text(a, "operator").equals("schema")) {
        ObjectNode row = a.deepCopy();
        try {
          String expected = Json.text(a, "expected");
          Json.require(
            expected.getBytes(StandardCharsets.UTF_8).length <= 65536,
            "Schema exceeds 64KB"
          );
          JsonNode schema = SchemaCheck.parse(expected),
            data = SchemaCheck.parse(body);
          String target = Json.text(a, "target");
          if (!target.equals("body")) {
            Json.require(target.startsWith("/"), "Schema target needs body or JSON Pointer");
            data = data.at(target);
            Json.require(!data.isMissingNode(), "Missing schema target");
          }
          ObjectNode result = SchemaCheck.check(schema, data);
          row.put("passed", result.path("state").asText().equals("passed"));
          row.set("schemaResult", result);
        } catch (Exception e) {
          row.put("passed", false);
          row.set(
            "schemaResult",
            Json.obj()
              .put("state", "incomplete")
              .put("message", "Schema/target could not be checked")
          );
        }
        out.add(row);
        continue;
      }
      String target = Json.text(a, "target"),
        expected = Json.text(a, "expected"),
        actual = "";
      boolean exists = true;
      try {
        actual = switch (target) {
          case "status" -> Integer.toString(status);
          case "time" -> Long.toString(elapsed);
          case "body" -> body;
          default -> {
            if (target.startsWith("header:")) {
              String name = target.substring(7);
              Json.require(
                name.matches("[!#$%&'*+.^_`|~0-9A-Za-z-]+"),
                "Invalid assertion header name"
              );
              JsonNode found = null;
              for (JsonNode header : headers)
                if (Json.text(header, "key").equalsIgnoreCase(name)) {
                  found = header;
                  break;
                }
              exists = found != null;
              yield exists ? Json.text(found, "value") : "";
            }
            if (!parseAttempted) {
              parseAttempted = true;
              try {
                parsed = Json.parse(body);
              } catch (IOException invalid) {
                parsed = null;
              }
            }
            JsonNode n = parsed == null ? null : parsed.at(target);
            exists = n != null && !n.isMissingNode();
            yield exists ? Json.text(n) : "";
          }
        };
      } catch (Exception e) {
        exists = false;
      }
      boolean passed = switch (Json.text(a, "operator")) {
        case "equals" -> exists && actual.equals(expected);
        case "contains" -> exists && actual.contains(expected);
        case "exists" -> exists && !actual.isEmpty();
        case "lessThan" -> {
          try {
            yield exists &&
              new java.math.BigDecimal(actual).compareTo(new java.math.BigDecimal(expected)) < 0;
          } catch (NumberFormatException invalid) {
            yield false;
          }
        }
        default -> false;
      };
      ObjectNode row = a.deepCopy();
      out.add(row.put("passed", passed));
    }
    return out;
  }

  static String safeError(Throwable e) {
    Throwable t = e;
    while (
        (t instanceof ExecutionException || t instanceof CompletionException) &&
        t.getCause() != null
      )
      t = t.getCause();
    if (t instanceof IllegalArgumentException) return t.getMessage();
    if (
      t instanceof CancellationException || t instanceof InterruptedException
    ) return "Cancelled by user";
    if (
      t instanceof TimeoutException || t instanceof HttpTimeoutException
    ) return "Request timed out";
    if (t instanceof java.net.ConnectException) return "Could not connect to endpoint";
    if (t instanceof javax.net.ssl.SSLException) return "TLS verification failed";
    return "Request failed. Check endpoint, TLS and connection.";
  }

  synchronized void clear() {
    runnerContracts.clear();
    workflow.cancel();
    privateImport.clear();
    for (Run r : runs.values()) r.cancel("Cancelled by user");
    runs.clear();
    secrets.clear();
    mcp.cancel();
    clientCertificates.clear();
    cookies.clear();
    proxies.clear();
    device.clear();
    pkce.clear();
    mqtt.cancel();
    mqtt.decline();
    subscription.cancel();
    subscription.decline();
    grpc.cancel();
    grpc.decline();
    socketio.cancel();
    socketio.decline();
    assistant.cancel();
  }

  public synchronized void close() {
    workflow.cancel();
    closed = true;
    clear();
    workers.shutdownNow();
    timer.shutdownNow();
  }
}
