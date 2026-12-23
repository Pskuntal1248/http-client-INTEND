package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class PythonSourceTest {

  @Test
  void staticRoutesWithoutImportOrExecution() throws Exception {
    var r = PythonSource.analyze(
      Json.obj()
        .put("name", "api.py")
        .put(
          "text",
          "import this_module_does_not_exist\nraise RuntimeError('never execute')\n@app.get('/users')\ndef users(): return []\n"
        )
    );
    assertEquals(1, r.path("routes").size());
    assertEquals("GET", r.at("/routes/0/method").asText());
    assertEquals(0, r.path("requestsSent").asInt());
  }

  @Test
  void boundsAndDynamicRoutesRefused() throws Exception {
    assertThrows(Exception.class, () ->
      PythonSource.analyze(Json.obj().put("text", "x".repeat(65537)))
    );
    var r = PythonSource.analyze(
      Json.obj().put("name", "x.py").put("text", "@app.get(path)\ndef users(): pass")
    );
    assertEquals(0, r.path("routes").size());
  }

  @Test
  void localApiInspectionOmitsValuesAndNoInference() throws Exception {
    var request = Json.obj()
      .put("method", "POST")
      .put("protocol", "http")
      .put("authKind", "none")
      .put("bodyPresent", true)
      .put("templatePresent", true);
    request.set("headerNames", Json.arr().add("X-Test").add("x-test"));
    var context = Json.obj();
    context.set("request", request);
    context.set(
      "response",
      Json.obj()
        .put("state", "complete")
        .put("status", 403)
        .put("eventsPresent", false)
        .put(
          "body",
          "{\"id\":9007199254740993,\"name\":\"private-not-output\",\"flags\":[true,null]}"
        )
    );
    var data = Json.obj().put("operation", "inspect_api");
    data.set("context", context);
    var r = PythonSource.analyze(data);
    assertEquals(0, r.path("modelCalls").asInt());
    assertTrue(r.at("/observed/json").asBoolean());
    assertFalse(r.toString().contains("private-not-output"));
    assertFalse(r.toString().contains("9007199254740993"));
    assertTrue(r.path("hints").size() >= 4);
    ((com.fasterxml.jackson.databind.node.ObjectNode) context.path("response")).put(
      "body",
      "[" + "0,".repeat(1000) + "0]"
    );
    r = PythonSource.analyze(data);
    assertFalse(r.at("/observed/json").asBoolean());
    assertFalse(r.path("observed").has("paths"));
  }

  @Test
  void assistantProjectionCannotReadExcludedResponseOrRequestValues() throws Exception {
    var request = Json.obj()
      .put("method", "GET")
      .put("protocol", "http")
      .put("url", "https://private.invalid/secret?token=private")
      .put("authType", "bearer")
      .put("body", "[Excluded]");
    request.set(
      "headers",
      Json.arr().add(Json.obj().put("key", "X-Test").put("value", "private-value"))
    );
    var report = PythonSource.assistant(request, Json.obj().put("excluded", true));
    assertTrue(report.path("observed").isNull());
    assertFalse(report.toString().contains("private-value"));
    assertFalse(report.toString().contains("private.invalid"));
    report = PythonSource.assistant(
      request,
      Json.obj().put("status", 200).put("body", "{\"id\":\"private-value\"}")
    );
    assertEquals("/id", report.at("/observed/paths/1/pointer").asText());
    assertFalse(report.toString().contains("private-value"));
  }

  @Test
  void multipleLiteralAndDynamicRegistrationsRemainQualified() throws Exception {
    String code =
      "from fastapi import APIRouter\nrouter=APIRouter(prefix='/api')\napp.include_router(router,prefix='/one')\napp.include_router(router,prefix='/two')\napp.include_router(router,prefix=dynamic)\n@router.get('/x')\ndef x(): pass\n";
    var r = PythonSource.analyze(Json.obj().put("name", "api.py").put("text", code));
    assertEquals(2, r.path("routes").size());
    assertEquals("/one/api/x", r.at("/routes/0/path").asText());
    assertEquals("/two/api/x", r.at("/routes/1/path").asText());
    assertTrue(r.at("/routes/0/confidence").asText().contains("dynamic registrations unresolved"));
    r = PythonSource.analyze(
      Json.obj()
        .put("name", "api.py")
        .put("text", "router=APIRouter(prefix=dynamic)\n@router.get('/x')\ndef x(): pass\n")
    );
    assertEquals("/x", r.at("/routes/0/path").asText());
    assertTrue(r.at("/routes/0/confidence").asText().contains("unresolved dynamic router prefix"));
  }

  @Test
  void routeLimitIsVisibleRatherThanFullCoverage() throws Exception {
    StringBuilder code = new StringBuilder();
    for (int i = 0; i < 35; i++) code.append("@app.get('/x" + i + "')\ndef x" + i + "():pass\n");
    var r = PythonSource.analyze(Json.obj().put("name", "api.py").put("text", code.toString()));
    assertEquals(30, r.path("routes").size());
    assertTrue(r.path("routesBounded").asBoolean());
  }
}
