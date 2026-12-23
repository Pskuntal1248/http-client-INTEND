package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.junit.jupiter.api.*;

class ReproductionTest {

  @org.junit.jupiter.api.io.TempDir
  java.nio.file.Path temp;

  RuntimeTest fixture;

  @BeforeEach
  void setup() throws Exception {
    fixture = new RuntimeTest();
    fixture.temp = temp;
    fixture.setup();
  }

  @AfterEach
  void cleanup() {
    fixture.cleanup();
  }

  ObjectNode req(String path) {
    return fixture.req(path);
  }

  String start(ObjectNode r) throws Exception {
    return fixture.start(r);
  }

  JsonNode call(String n, ObjectNode a) throws Exception {
    return fixture.call(n, a);
  }

  JsonNode waitRun(String id) throws Exception {
    return fixture.waitRun(id);
  }

  ObjectNode args(ObjectNode r) {
    ObjectNode a = Json.obj().put("retainReproduction", true);
    a.set("request", r);
    a.set("environment", Json.empty().path("environments").get(0));
    a.set("extensions", Json.arr());
    return a;
  }

  String retained(ObjectNode a) throws Exception {
    return call("start_request", a).asText();
  }

  @Test
  void optinExactResolvedPrivateDataNeverPollsOrPersists() throws Exception {
    var r = req("/echo?q=private-query").put("method", "POST").put("body", "雪 {{uuid}}");
    ((ArrayNode) r.path("headers")).add(Json.pair("Authorization", "").put("secret", true));
    call(
      "set_secret",
      Json.obj()
        .put("key", "request:request-1:header:Authorization")
        .put("value", "Bearer PRIVATE_FIXTURE")
    );
    var a = args(r);
    String id = retained(a);
    var run = waitRun(id);
    assertFalse(run.toString().contains("PRIVATE_FIXTURE"));
    a.put("id", id);
    var data = call("prepare_reproduction", a);
    assertEquals("Bearer PRIVATE_FIXTURE", data.at("/headers/authorization").asText());
    assertEquals(
      Json.text(run, "body"),
      new String(Base64.getDecoder().decode(Json.text(data, "bodyBase64")), StandardCharsets.UTF_8)
    );
    assertEquals(201, data.path("observedStatus").asInt());
    assertFalse(data.has("response"));
    assertEquals(data, call("prepare_reproduction", a));
    r.put("body", "changed");
    assertThrows(Exception.class, () -> call("prepare_reproduction", a));
  }

  @Test
  void sessionChangesDiscardClearAndDefaultFailClosed() throws Exception {
    var r = req("/ok");
    var a = args(r);
    String id = start(r);
    waitRun(id);
    a.put("id", id);
    assertThrows(Exception.class, () -> call("prepare_reproduction", a));
    id = retained(a);
    waitRun(id);
    a.put("id", id);
    assertTrue(call("prepare_reproduction", a).has("url"));
    call("discard_reproduction", Json.obj().put("id", id));
    assertThrows(Exception.class, () -> call("prepare_reproduction", a));
    id = retained(a);
    waitRun(id);
    a.put("id", id);
    call("set_secret", Json.obj().put("key", "request:request-1:auth").put("value", "new-secret"));
    assertThrows(Exception.class, () -> call("prepare_reproduction", a));
    call("clear_session", Json.obj());
    assertThrows(Exception.class, () -> call("prepare_reproduction", a));
  }

  @Test
  void unsupportedAndFailedRequestsNeverOfferReproduction() throws Exception {
    for (String k : List.of("useSessionCookies", "useClientCertificate")) {
      var r = req("/ok").put(k, true);
      assertThrows(Exception.class, () -> retained(args(r)));
    }
    var cookie = req("/ok");
    ((ArrayNode) cookie.path("headers")).add(Json.pair("Cookie", "fixture"));
    assertThrows(Exception.class, () -> retained(args(cookie)));
    var r = req("/echo");
    ((ObjectNode) r.path("auth")).put("kind", "digest");
    assertThrows(Exception.class, () -> retained(args(r)));
    var a = args(req("/huge"));
    String id = retained(a);
    assertEquals("error", Json.text(waitRun(id), "state"));
    a.put("id", id);
    assertThrows(Exception.class, () -> call("prepare_reproduction", a));
  }

  @Test
  void graphqlFormAndCommentBytesAreActualOutgoingPayload() throws Exception {
    for (String mode : List.of("graphql", "urlencoded", "multipart", "comments")) {
      var r = req("/echo").put("method", "POST");
      if (mode.equals("graphql")) r.put("protocol", "graphql")
        .put("body", "query Q { value }")
        .put("operationName", "Q")
        .put("variables", "{\"n\":1}");
      else if (mode.equals("comments")) r.put("body", "{/*ignore*/\"a\":1}").put(
        "jsonComments",
        true
      );
      else {
        r.put("bodyMode", mode);
        r.set("form", Json.arr().add(Json.pair("n", "雪 &")).add(Json.pair("n", "second")));
      }
      var a = args(r);
      String id = retained(a);
      var run = waitRun(id);
      a.put("id", id);
      var data = call("prepare_reproduction", a);
      assertEquals(
        Json.text(run, "body"),
        new String(
          Base64.getDecoder().decode(Json.text(data, "bodyBase64")),
          StandardCharsets.UTF_8
        )
      );
      assertTrue(data.at("/headers/content-type").asText().length() > 0);
    }
  }
}
