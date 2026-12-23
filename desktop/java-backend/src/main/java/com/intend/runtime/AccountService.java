package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.math.BigInteger;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

/** Explicitly configured loopback development account service. No automatic cloud setup. */
final class AccountService implements AutoCloseable {

  static final int LIMIT = 1024 * 1024;

  record Provider(
    String id,
    String clientId,
    String clientSecret,
    String authorize,
    String token,
    String identity,
    String issuer,
    String jwks,
    String callback
  ) {}

  record Pending(
    Provider provider,
    String state,
    String verifier,
    String nonce,
    String finish,
    long expires,
    String subject,
    String display
  ) {}

  record Session(String user, String provider, String display, long expires, String subject) {}

  final Map<String, Provider> providers = new LinkedHashMap<>();
  final Map<String, Pending> pending = new HashMap<>();
  final Map<String, Session> sessions = new HashMap<>();
  final HttpClient http = HttpClient.newBuilder()
    .connectTimeout(Duration.ofSeconds(10))
    .followRedirects(HttpClient.Redirect.NEVER)
    .build();
  final AccountRepositories repositories;
  final AccountTeams teams;
  final HttpServer server;
  final ExecutorService executor = Executors.newFixedThreadPool(4);
  final String origin;

  AccountService(int port, JsonNode config) throws Exception {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 16);
    origin = "http://127.0.0.1:" + server.getAddress().getPort();
    for (JsonNode c : config.path("providers")) {
      String id = Json.text(c, "id");
      Json.require(
        Set.of("google", "github").contains(id) && !providers.containsKey(id),
        "Provider must be unique google or github"
      );
      String secretEnv = Json.text(c, "clientSecretEnv");
      String secret = secretEnv.isBlank() ? "" : System.getenv(secretEnv);
      Json.require(secret != null, "Configured provider secret environment is unavailable");
      Provider p = new Provider(
        id,
        required(c, "clientId"),
        secret,
        endpoint(c, "authorize"),
        endpoint(c, "token"),
        endpoint(c, "identity"),
        Json.text(c, "issuer"),
        id.equals("google") ? endpoint(c, "jwks") : "",
        origin + "/callback/" + id
      );
      if (id.equals("google")) Json.require(!p.issuer.isBlank(), "Google issuer required");
      providers.put(id, p);
    }
    repositories = new AccountRepositories(this, config.path("githubApp"));
    String teamDirectory = Json.text(config, "teamDirectory");
    teams = teamDirectory.isBlank() ? null : new AccountTeams(java.nio.file.Path.of(teamDirectory));
    Json.require(
      !providers.isEmpty(),
      "Configure at least one provider; no default real provider setup"
    );
    server.setExecutor(executor);
    server.createContext("/", this::handle);
  }

  static String required(JsonNode c, String k) {
    String v = Json.text(c, k);
    Json.require(!v.isBlank() && v.length() < 4096, "Missing or oversized " + k);
    return v;
  }

  static String endpoint(JsonNode c, String k) {
    String s = required(c, k);
    URI u = URI.create(s);
    Json.require(
      u.getUserInfo() == null &&
        u.getFragment() == null &&
        u.getHost() != null &&
        ("https".equals(u.getScheme()) ||
          ("http".equals(u.getScheme()) &&
            Set.of("127.0.0.1", "localhost", "::1").contains(u.getHost()))),
      "Provider endpoints require HTTPS or explicit loopback"
    );
    return s;
  }

  void start() {
    server.start();
  }

  public void close() {
    server.stop(0);
    executor.shutdownNow();
    if (teams != null) try {
      teams.close();
    } catch (Exception ignored) {}
    synchronized (this) {
      pending.clear();
      sessions.clear();
    }
  }

  static String random() {
    byte[] b = new byte[32];
    new SecureRandom().nextBytes(b);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
  }

  static String hash(String v) throws Exception {
    return Base64.getUrlEncoder()
      .withoutPadding()
      .encodeToString(
        MessageDigest.getInstance("SHA-256").digest(v.getBytes(StandardCharsets.UTF_8))
      );
  }

  static String enc(String s) {
    return URLEncoder.encode(s, StandardCharsets.UTF_8);
  }

  static String form(Map<String, String> fields) {
    return String.join(
      "&",
      fields
        .entrySet()
        .stream()
        .map(e -> enc(e.getKey()) + "=" + enc(e.getValue()))
        .toList()
    );
  }

  static Map<String, String> query(String q) {
    Map<String, String> r = new HashMap<>();
    if (q == null) return r;
    Json.require(q.length() < 16384, "Callback too long");
    for (String v : q.split("&")) {
      String[] a = v.split("=", 2);
      String key = URLDecoder.decode(a[0], StandardCharsets.UTF_8);
      Json.require(!r.containsKey(key), "Duplicate callback parameter");
      r.put(key, URLDecoder.decode(a.length == 2 ? a[1] : "", StandardCharsets.UTF_8));
    }
    return r;
  }

  synchronized void prune() {
    long now = Instant.now().getEpochSecond();
    pending.values().removeIf(p -> p.expires < now);
    sessions.values().removeIf(s -> s.expires < now);
  }

  synchronized ObjectNode begin(String provider) throws Exception {
    prune();
    Json.require(pending.size() < 100, "Too many sign-in attempts");
    Provider p = providers.get(provider);
    Json.require(p != null, "Provider not configured");
    String state = random(),
      verifier = random(),
      nonce = random(),
      finish = random();
    Pending v = new Pending(
      p,
      state,
      verifier,
      nonce,
      finish,
      Instant.now().getEpochSecond() + 300,
      "",
      ""
    );
    pending.put(state, v);
    Map<String, String> fields = new LinkedHashMap<>();
    fields.put("client_id", p.clientId);
    fields.put("redirect_uri", p.callback);
    fields.put("response_type", "code");
    fields.put("state", state);
    fields.put("code_challenge", hash(verifier));
    fields.put("code_challenge_method", "S256");
    fields.put("scope", p.id.equals("google") ? "openid profile" : "read:user");
    if (p.id.equals("google")) fields.put("nonce", nonce);
    else fields.put("allow_signup", "false");
    return Json.obj()
      .put("state", state)
      .put("finishSecret", finish)
      .put("authorizationUrl", p.authorize + (p.authorize.contains("?") ? "&" : "?") + form(fields))
      .put("expiresIn", 300)
      .put("notice", "Sign-in only. No repo connection, workspace upload or model disclosure.");
  }

  JsonNode get(String url, String token) throws Exception {
    HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(url))
      .timeout(Duration.ofSeconds(15))
      .header("Accept", "application/json");
    if (token != null) b.header("Authorization", "Bearer " + token);
    return fetch(b.GET().build());
  }

  JsonNode fetch(HttpRequest request) throws Exception {
    HttpResponse<java.io.InputStream> response = http.send(
      request,
      HttpResponse.BodyHandlers.ofInputStream()
    );
    try (var stream = response.body()) {
      byte[] bytes = stream.readNBytes(LIMIT + 1);
      Json.require(
        response.statusCode() == 200 && bytes.length <= LIMIT,
        "Provider response refused"
      );
      JsonNode n = Json.M.readTree(bytes);
      Json.require(n != null && n.isObject(), "Provider JSON object required");
      return n;
    }
  }

  synchronized void callback(String provider, Map<String, String> q) throws Exception {
    prune();
    String state = q.getOrDefault("state", "");
    Pending p = pending.remove(state);
    Json.require(
      p != null && p.provider.id.equals(provider),
      "Sign-in state expired or mismatched"
    );
    Json.require(
      !q.containsKey("error") && !q.getOrDefault("code", "").isBlank(),
      "Provider did not approve sign-in"
    );
    Map<String, String> fields = new LinkedHashMap<>();
    fields.put("grant_type", "authorization_code");
    fields.put("code", q.get("code"));
    fields.put("client_id", p.provider.clientId);
    fields.put("redirect_uri", p.provider.callback);
    fields.put("code_verifier", p.verifier);
    if (!p.provider.clientSecret.isEmpty()) fields.put("client_secret", p.provider.clientSecret);
    JsonNode tokens = fetch(
      HttpRequest.newBuilder(URI.create(p.provider.token))
        .timeout(Duration.ofSeconds(15))
        .header("Accept", "application/json")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .POST(HttpRequest.BodyPublishers.ofString(form(fields)))
        .build()
    );
    String subject, display;
    if (provider.equals("google")) {
      JsonNode claims = verifyGoogle(required(tokens, "id_token"), p);
      subject = required(claims, "sub");
      display = Json.text(claims, "name");
    } else {
      String scopes = Json.text(tokens, "scope");
      Set<String> actual = new HashSet<>(Arrays.asList(scopes.split("[ ,]+")));
      actual.remove("");
      Json.require(
        tokens.path("scope").isTextual() && actual.equals(Set.of("read:user")),
        "GitHub returned broader scopes; sign-in refused, no repository use"
      );
      String access = required(tokens, "access_token");
      JsonNode identity = get(p.provider.identity, access);
      Json.require(
        identity.path("id").isIntegralNumber() && identity.path("id").asLong() > 0,
        "GitHub identity id required"
      );
      subject = identity.path("id").asText();
      display = Json.text(identity, "login");
    }
    Json.require(subject.length() <= 255 && display.length() <= 255, "Identity exceeds bounds");
    pending.put(
      state,
      new Pending(p.provider, p.state, "", "", p.finish, p.expires, subject, display)
    );
  }

  JsonNode verifyGoogle(String jwt, Pending p) throws Exception {
    Json.require(jwt.length() < 65536, "ID token too large");
    String[] parts = jwt.split("\\.", -1);
    Json.require(parts.length == 3, "Malformed ID token");
    Base64.Decoder decoder = Base64.getUrlDecoder();
    JsonNode header = Json.M.readTree(decoder.decode(parts[0])),
      claims = Json.M.readTree(decoder.decode(parts[1]));
    Json.require(
      header.isObject() &&
        claims.isObject() &&
        Json.text(header, "alg").equals("RS256") &&
        !header.has("crit"),
      "Unsupported ID token signature"
    );
    JsonNode keys = get(p.provider.jwks, null).path("keys");
    Json.require(keys.isArray() && keys.size() <= 20, "Invalid signing keys");
    PublicKey key = null;
    for (JsonNode k : keys)
      if (
        Json.text(k, "kid").equals(Json.text(header, "kid")) &&
        Json.text(k, "kty").equals("RSA") &&
        (!k.has("use") || Json.text(k, "use").equals("sig")) &&
        (!k.has("alg") || Json.text(k, "alg").equals("RS256"))
      ) {
        Json.require(key == null, "Ambiguous signing key");
        byte[] n = decoder.decode(required(k, "n")),
          e = decoder.decode(required(k, "e"));
        Json.require(n.length >= 256 && n.length <= 1024 && e.length <= 8, "Invalid RSA key size");
        key = KeyFactory.getInstance("RSA").generatePublic(
          new RSAPublicKeySpec(new BigInteger(1, n), new BigInteger(1, e))
        );
      }
    Json.require(key != null, "Signing key not found");
    Signature s = Signature.getInstance("SHA256withRSA");
    s.initVerify(key);
    s.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
    Json.require(s.verify(decoder.decode(parts[2])), "ID token signature invalid");
    long now = Instant.now().getEpochSecond();
    Json.require(
      Json.text(claims, "iss").equals(p.provider.issuer) &&
        claims.path("aud").isTextual() &&
        Json.text(claims, "aud").equals(p.provider.clientId) &&
        (!claims.has("azp") || Json.text(claims, "azp").equals(p.provider.clientId)) &&
        claims.path("exp").isIntegralNumber() &&
        claims.path("exp").asLong() > now &&
        claims.path("iat").isIntegralNumber() &&
        claims.path("iat").asLong() <= now + 30 &&
        claims.path("iat").asLong() >= now - 600 &&
        Json.text(claims, "nonce").equals(p.nonce),
      "ID token claims invalid"
    );
    return claims;
  }

  synchronized ObjectNode finish(JsonNode args) throws Exception {
    prune();
    String state = Json.text(args, "state");
    Pending p = pending.get(state);
    Json.require(
      p != null &&
        MessageDigest.isEqual(
          p.finish.getBytes(StandardCharsets.UTF_8),
          Json.text(args, "finishSecret").getBytes(StandardCharsets.UTF_8)
        ),
      "Sign-in attempt expired or secret invalid"
    );
    if (p.subject.isEmpty()) return Json.obj().put("ready", false);
    Json.require(sessions.size() < 1000, "Too many sessions");
    pending.remove(state);
    String token = random(),
      user = hash(p.provider.id + ":" + p.subject);
    Session session = new Session(
      user,
      p.provider.id,
      p.display,
      Instant.now().getEpochSecond() + 3600,
      p.subject
    );
    sessions.put(hash(token), session);
    ObjectNode out = status(session);
    return out.put("ready", true).put("sessionToken", token);
  }

  static ObjectNode status(Session s) {
    return Json.obj()
      .put("userId", s.user)
      .put("provider", s.provider)
      .put("displayName", s.display)
      .put("expiresAt", s.expires)
      .put("repoConnected", false);
  }

  synchronized Session authenticate(String token) throws Exception {
    prune();
    Session s = sessions.get(hash(token));
    Json.require(s != null, "Account session expired or revoked");
    return s;
  }

  synchronized void cancel(JsonNode args) {
    Pending p = pending.get(Json.text(args, "state"));
    if (p != null && p.finish.equals(Json.text(args, "finishSecret"))) pending.remove(p.state);
  }

  synchronized void logout(String token) throws Exception {
    sessions.remove(hash(token));
  }

  void handle(HttpExchange exchange) throws java.io.IOException {
    try {
      Json.require(
        exchange.getRequestHeaders().getFirst("Origin") == null,
        "Direct browser API requests refused; use desktop bridge"
      );
      String path = exchange.getRequestURI().getPath(),
        method = exchange.getRequestMethod();
      if (path.startsWith("/callback/") && method.equals("GET")) {
        callback(path.substring(10), query(exchange.getRequestURI().getRawQuery()));
        reply(
          exchange,
          200,
          Json.obj().put(
            "message",
            "Sign-in completed. Return to INTEND. No repository or workspace access was granted."
          )
        );
        return;
      }
      Json.require(method.equals("POST"), "POST required");
      byte[] bytes = exchange.getRequestBody().readNBytes(LIMIT + 1);
      Json.require(bytes.length <= LIMIT, "Account request too large");
      JsonNode args = bytes.length == 0 ? Json.obj() : Json.M.readTree(bytes);
      Json.require(args != null && args.isObject(), "Account JSON object required");
      ObjectNode out;
      switch (path) {
        case "/begin":
          out = begin(Json.text(args, "provider"));
          break;
        case "/finish":
          out = finish(args);
          break;
        case "/cancel":
          cancel(args);
          out = Json.obj().put("cancelled", true);
          break;
        default:
          String bearer = exchange.getRequestHeaders().getFirst("Authorization");
          Json.require(bearer != null && bearer.startsWith("Bearer "), "Account sign-in required");
          String token = bearer.substring(7);
          Session session = authenticate(token);
          if (path.equals("/session")) out = status(session);
          else if (path.equals("/logout")) {
            logout(token);
            out = Json.obj().put("signedOut", true);
          } else if (path.startsWith("/repo/")) out = repositories.dispatch(path, args, session);
          else if (path.startsWith("/team/")) {
            Json.require(teams != null, "Private team store not configured");
            out = teams.dispatch(path.substring(6), args, session);
          } else throw new IllegalArgumentException("Unknown account endpoint");
      }
      reply(exchange, 200, out);
    } catch (Exception failure) {
      reply(
        exchange,
        400,
        Json.obj().put(
          "error",
          "Account action refused. Check configuration, consent, session and retry explicitly. No automatic retry."
        )
      );
    } finally {
      exchange.close();
    }
  }

  static void reply(HttpExchange e, int status, ObjectNode body) throws java.io.IOException {
    byte[] bytes = Json.M.writeValueAsBytes(body);
    e.getResponseHeaders().set("Content-Type", "application/json");
    e.getResponseHeaders().set("Cache-Control", "no-store");
    e.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
    e.sendResponseHeaders(status, bytes.length);
    e.getResponseBody().write(bytes);
  }
}
