package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;

class AccountRepositoryTest {

  AccountService service;
  com.sun.net.httpserver.HttpServer provider;
  KeyPair pair;
  String base;

  @AfterEach
  void close() {
    service.close();
    provider.stop(0);
  }

  String branch = "a".repeat(40),
    tree = "b".repeat(40),
    blob;
  byte[] source = "@app.get('/fixture')\ndef fixture(): return {}\n".getBytes(
    StandardCharsets.UTF_8
  );
  int reads, writes, blobReads;
  String repoFailure = "";
  AccountService.Session user = new AccountService.Session(
    "fixture-user",
    "github",
    "Fixture",
    Instant.now().getEpochSecond() + 3600,
    "42"
  );

  @BeforeEach
  void configureRepo() throws Exception {
    KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
    gen.initialize(2048);
    pair = gen.generateKeyPair();
    provider = com.sun.net.httpserver.HttpServer.create(
      new java.net.InetSocketAddress("127.0.0.1", 0),
      0
    );
    base = "http://127.0.0.1:" + provider.getAddress().getPort();
    MessageDigest md = MessageDigest.getInstance("SHA-1");
    md.update(("blob " + source.length + "\0").getBytes(StandardCharsets.US_ASCII));
    blob = HexFormat.of().formatHex(md.digest(source));
    Path pem = Files.createTempFile("fixture-app-", ".pem");
    Files.writeString(
      pem,
      "-----BEGIN PRIVATE KEY-----\n" +
        Base64.getEncoder().encodeToString(pair.getPrivate().getEncoded()) +
        "\n-----END PRIVATE KEY-----\n"
    );
    provider.createContext("/repos/", e -> {
      try {
        String auth = e.getRequestHeaders().getFirst("Authorization"),
          path = e.getRequestURI().getPath();
        ObjectNode out = Json.obj();
        assertEquals("GET", e.getRequestMethod());
        reads++;
        if (path.endsWith("/installation")) {
          verifyApp(auth);
          out.put("id", 7);
          out.set(
            "account",
            Json.obj()
              .put("type", "User")
              .put("id", repoFailure.equals("owner") ? 99 : 42)
          );
        } else {
          assertEquals("Bearer installation-fixture", auth);
          if (path.endsWith("/commits/main")) {
            out.put("sha", branch);
            out.set("commit", Json.obj().set("tree", Json.obj().put("sha", tree)));
          } else if (path.contains("/git/trees/")) {
            out.put("truncated", repoFailure.equals("truncated"));
            out.set(
              "tree",
              Json.arr().add(
                Json.obj()
                  .put("type", "blob")
                  .put("mode", "100644")
                  .put("path", repoFailure.equals("path") ? "../escape.py" : "fixture.py")
                  .put("sha", blob)
                  .put("size", source.length)
              )
            );
          } else if (path.contains("/git/blobs/")) {
            blobReads++;
            out
              .put("encoding", "base64")
              .put("size", source.length)
              .put("sha", blob)
              .put(
                "content",
                Base64.getEncoder().encodeToString(
                  repoFailure.equals("blob") ? new byte[source.length] : source
                )
              );
          } else out.put("default_branch", "main");
        }
        AccountService.reply(e, 200, out);
      } catch (Exception failure) {
        throw new RuntimeException(failure);
      } finally {
        e.close();
      }
    });
    provider.createContext("/app/", e -> {
      try {
        assertEquals("POST", e.getRequestMethod());
        verifyApp(e.getRequestHeaders().getFirst("Authorization"));
        JsonNode input = Json.M.readTree(e.getRequestBody());
        assertEquals("repo", input.path("repositories").get(0).asText());
        assertEquals("read", input.path("permissions").path("contents").asText());
        assertEquals(2, input.path("permissions").size());
        writes++;
        ObjectNode out = Json.obj()
          .put("token", "installation-fixture")
          .put("expires_at", Instant.now().plusSeconds(3500).toString());
        out.set(
          "permissions",
          Json.obj()
            .put("contents", repoFailure.equals("write") ? "write" : "read")
            .put("metadata", "read")
        );
        out.set("repositories", Json.arr().add(Json.obj().put("full_name", "fixture/repo")));
        AccountService.reply(e, 201, out);
      } catch (Exception failure) {
        throw new RuntimeException(failure);
      } finally {
        e.close();
      }
    });
    provider.start();
    ObjectNode config = Json.obj();
    config.set(
      "providers",
      Json.arr().add(
        Json.obj()
          .put("id", "github")
          .put("clientId", "fixture-client")
          .put("authorize", base + "/authorize")
          .put("token", base + "/token")
          .put("identity", base + "/identity")
      )
    );
    config.set(
      "githubApp",
      Json.obj().put("api", base).put("appId", "123").put("privateKeyPath", pem.toString())
    );
    service = new AccountService(0, config);
    service.start();
  }

  void verifyApp(String auth) throws Exception {
    String[] jwt = auth.substring(7).split("\\.");
    Signature sig = Signature.getInstance("SHA256withRSA");
    sig.initVerify(pair.getPublic());
    sig.update((jwt[0] + "." + jwt[1]).getBytes(StandardCharsets.US_ASCII));
    assertTrue(sig.verify(Base64.getUrlDecoder().decode(jwt[2])));
    JsonNode claims = Json.M.readTree(Base64.getUrlDecoder().decode(jwt[1]));
    assertEquals("123", claims.path("iss").asText());
    assertTrue(claims.path("exp").asLong() > Instant.now().getEpochSecond());
  }

  ObjectNode prepare() throws Exception {
    return service.repositories.dispatch(
      "/repo/prepare",
      Json.obj().put("owner", "fixture").put("repository", "repo"),
      user
    );
  }

  @Test
  void exactReviewThenReadOnlyCopyAndSingleUse() throws Exception {
    ObjectNode review = prepare();
    assertEquals(0, blobReads);
    JsonNode files = service.repositories.dispatch("/repo/fetch", review, user).path("files");
    assertEquals("fixture.py", files.get(0).path("path").asText());
    assertArrayEquals(source, Base64.getDecoder().decode(files.get(0).path("base64").asText()));
    assertEquals(2, writes);
    assertThrows(Exception.class, () -> service.repositories.dispatch("/repo/fetch", review, user));
  }

  @Test
  void permissionIdentityInventoryPathAndBlobFailuresRefuse() throws Exception {
    for (String fail : List.of("owner", "write", "truncated", "path")) {
      repoFailure = fail;
      assertThrows(Exception.class, this::prepare, fail);
    }
    repoFailure = "";
    ObjectNode review = prepare();
    repoFailure = "blob";
    assertThrows(Exception.class, () -> service.repositories.dispatch("/repo/fetch", review, user));
  }

  @Test
  void cancelledStaleBranchOtherAccountAndGoogleRefuse() throws Exception {
    ObjectNode cancelled = prepare();
    service.repositories.dispatch("/repo/cancel", cancelled, user);
    assertThrows(Exception.class, () ->
      service.repositories.dispatch("/repo/fetch", cancelled, user)
    );
    ObjectNode review = prepare();
    branch = "c".repeat(40);
    ObjectNode stale = review;
    assertThrows(Exception.class, () -> service.repositories.dispatch("/repo/fetch", stale, user));
    assertThrows(Exception.class, () ->
      service.repositories.dispatch(
        "/repo/prepare",
        Json.obj().put("owner", "fixture").put("repository", "repo"),
        new AccountService.Session("g", "google", "google", 9999999999L, "42")
      )
    );
  }

  @Test
  void managedSourceRejectsTraversalAndKeepsOpaqueCapabilities() throws Exception {
    Store store = new Store(Files.createTempDirectory("account-source-test-"));
    SourceView view = new SourceView();
    ObjectNode result = Json.obj();
    result.set(
      "files",
      Json.arr().add(
        Json.obj().put("path", "safe.py").put("base64", Base64.getEncoder().encodeToString(source))
      )
    );
    ObjectNode opened = AccountSource.save(store, view, result);
    assertEquals(1, opened.path("files").size());
    assertTrue(
      view
        .read(opened.path("rootId").asText(), opened.path("files").get(0).path("id").asText())
        .path("text")
        .asText()
        .contains("fixture")
    );
    ((ObjectNode) result.path("files").get(0)).put("path", "../escape.py");
    assertThrows(Exception.class, () -> AccountSource.save(store, view, result));
  }
}
