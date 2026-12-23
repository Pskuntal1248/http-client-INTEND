package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;

class AccountServiceTest {

  AccountService service;
  HttpServer provider;
  KeyPair pair;
  String base;
  Map<String, String> authorize;
  String fail = "";
  int exchanges;

  @BeforeEach
  void setup() throws Exception {
    KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
    gen.initialize(2048);
    pair = gen.generateKeyPair();
    provider = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    base = "http://127.0.0.1:" + provider.getAddress().getPort();
    provider.createContext("/token", e -> {
      try {
        Map<String, String> form = AccountService.query(
          new String(e.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)
        );
        exchanges++;
        assertEquals("one-code", form.get("code"));
        assertEquals(
          authorize.get("code_challenge"),
          AccountService.hash(form.get("code_verifier"))
        );
        ObjectNode out = Json.obj()
          .put("access_token", "fixture-access")
          .put("scope", fail.equals("broad") ? "read:user,repo" : "read:user");
        out.put("id_token", jwt());
        AccountService.reply(e, 200, out);
      } catch (Exception error) {
        throw new RuntimeException(error);
      } finally {
        e.close();
      }
    });
    provider.createContext("/identity", e -> {
      assertEquals("Bearer fixture-access", e.getRequestHeaders().getFirst("Authorization"));
      AccountService.reply(e, 200, Json.obj().put("id", 42).put("login", "Fixture user"));
      e.close();
    });
    provider.createContext("/keys", e -> {
      RSAPublicKey key = (RSAPublicKey) pair.getPublic();
      ObjectNode out = Json.obj();
      out.set(
        "keys",
        Json.arr().add(
          Json.obj()
            .put("kid", "one")
            .put("kty", "RSA")
            .put("n", b64(unsigned(key.getModulus().toByteArray())))
            .put("e", b64(unsigned(key.getPublicExponent().toByteArray())))
        )
      );
      AccountService.reply(e, 200, out);
      e.close();
    });
    provider.start();
    ObjectNode config = Json.obj();
    ArrayNode p = Json.arr();
    for (String id : List.of("google", "github"))
      p.add(
        Json.obj()
          .put("id", id)
          .put("clientId", "fixture-client")
          .put("authorize", base + "/authorize")
          .put("token", base + "/token")
          .put("identity", base + "/identity")
          .put("issuer", base)
          .put("jwks", base + "/keys")
      );
    config.set("providers", p);
    service = new AccountService(0, config);
    service.start();
  }

  @AfterEach
  void close() {
    service.close();
    provider.stop(0);
  }

  static byte[] unsigned(byte[] b) {
    return b.length > 1 && b[0] == 0 ? Arrays.copyOfRange(b, 1, b.length) : b;
  }

  static String b64(byte[] b) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
  }

  String jwt() throws Exception {
    long now = Instant.now().getEpochSecond();
    ObjectNode header = Json.obj()
      .put("alg", fail.equals("alg") ? "none" : "RS256")
      .put("kid", "one");
    ObjectNode claims = Json.obj()
      .put("iss", fail.equals("issuer") ? "attacker" : base)
      .put("aud", fail.equals("audience") ? "other" : "fixture-client")
      .put("sub", "fixture-stable-subject")
      .put("nonce", fail.equals("nonce") ? "other" : authorize.get("nonce"))
      .put("iat", now)
      .put("exp", fail.equals("expired") ? now - 1 : now + 60)
      .put("name", "Fixture Google");
    String body =
      b64(Json.M.writeValueAsBytes(header)) + "." + b64(Json.M.writeValueAsBytes(claims));
    Signature s = Signature.getInstance("SHA256withRSA");
    s.initSign(pair.getPrivate());
    s.update(body.getBytes(StandardCharsets.US_ASCII));
    byte[] sig = s.sign();
    if (fail.equals("signature")) sig[0] ^= 1;
    return body + "." + b64(sig);
  }

  ObjectNode start(String id) throws Exception {
    ObjectNode started = service.begin(id);
    authorize = AccountService.query(
      URI.create(started.path("authorizationUrl").asText()).getRawQuery()
    );
    assertEquals("S256", authorize.get("code_challenge_method"));
    assertFalse(started.toString().contains("code_verifier"));
    return started;
  }

  @Test
  void googleIdentitySessionSingleUseAndLogout() throws Exception {
    ObjectNode started = start("google");
    assertFalse(service.finish(started).path("ready").asBoolean());
    service.callback("google", Map.of("state", started.path("state").asText(), "code", "one-code"));
    ObjectNode done = service.finish(started);
    assertTrue(done.path("ready").asBoolean());
    assertFalse(done.path("repoConnected").asBoolean());
    String token = done.path("sessionToken").asText();
    assertEquals("google", service.authenticate(token).provider());
    assertThrows(Exception.class, () -> service.finish(started));
    service.logout(token);
    assertThrows(Exception.class, () -> service.authenticate(token));
  }

  @Test
  void githubMinimalScopeNoRepoGrant() throws Exception {
    ObjectNode started = start("github");
    assertEquals("read:user", authorize.get("scope"));
    service.callback("github", Map.of("state", started.path("state").asText(), "code", "one-code"));
    assertEquals("Fixture user", service.finish(started).path("displayName").asText());
  }

  @Test
  void rejectsBroaderGithubScope() throws Exception {
    ObjectNode started = start("github");
    fail = "broad";
    assertThrows(Exception.class, () ->
      service.callback(
        "github",
        Map.of("state", started.path("state").asText(), "code", "one-code")
      )
    );
    assertThrows(Exception.class, () -> service.finish(started));
  }

  @Test
  void rejectsGoogleSignatureIssuerAudienceNonceExpiryAndAlgorithm() throws Exception {
    for (String bad : List.of("signature", "issuer", "audience", "nonce", "expired", "alg")) {
      ObjectNode started = start("google");
      fail = bad;
      assertThrows(
        Exception.class,
        () ->
          service.callback(
            "google",
            Map.of("state", started.path("state").asText(), "code", "one-code")
          ),
        bad
      );
      assertThrows(Exception.class, () -> service.finish(started));
    }
    assertEquals(6, exchanges);
  }

  @Test
  void cancelAndStateMismatchNeverExchangeCode() throws Exception {
    ObjectNode started = start("google");
    assertThrows(Exception.class, () ->
      service.callback(
        "github",
        Map.of("state", started.path("state").asText(), "code", "one-code")
      )
    );
    assertEquals(0, exchanges);
    ObjectNode second = start("google");
    service.cancel(second);
    ObjectNode finalStarted = second;
    assertThrows(Exception.class, () -> service.finish(finalStarted));
    assertEquals(0, exchanges);
  }

  @Test
  void finishSecretRequiredAndBrowserOriginRefused() throws Exception {
    ObjectNode started = start("google");
    ObjectNode wrong = started.deepCopy().put("finishSecret", "wrong");
    assertThrows(Exception.class, () -> service.finish(wrong));
    HttpResponse<String> response = HttpClient.newHttpClient().send(
      HttpRequest.newBuilder(URI.create(service.origin + "/begin"))
        .header("Origin", "http://attacker.test")
        .POST(HttpRequest.BodyPublishers.ofString("{}"))
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
    assertEquals(400, response.statusCode());
    assertEquals(0, exchanges);
  }

  @Test
  void expiredAttemptAndSessionRefuse() throws Exception {
    ObjectNode started = start("google");
    String state = started.path("state").asText();
    var p = service.pending.get(state);
    service.pending.put(
      state,
      new AccountService.Pending(
        p.provider(),
        p.state(),
        p.verifier(),
        p.nonce(),
        p.finish(),
        0,
        "",
        ""
      )
    );
    assertThrows(Exception.class, () -> service.finish(started));
    service.sessions.put(
      AccountService.hash("expired"),
      new AccountService.Session("id", "google", "name", 0, "subject")
    );
    assertThrows(Exception.class, () -> service.authenticate("expired"));
  }
}
