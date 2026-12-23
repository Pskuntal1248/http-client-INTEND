package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.*;

class SocketIoSessionTest {

  static ObjectNode request() {
    var r = Json.obj()
      .put("id", "sio-guard")
      .put("name", "Socket.IO guard")
      .put("collection", "Fixture")
      .put("protocol", "socketio")
      .put("method", "GET")
      .put("url", "http://127.0.0.1:1/")
      .put("body", "{}")
      .put("variables", "{}")
      .put("notes", "");
    r.set("auth", Json.obj().put("kind", "none").put("username", "").put("secret", ""));
    for (String k : List.of("headers", "params", "assertions", "captures")) r.set(k, Json.arr());
    return r;
  }

  @Test
  void eventGuard() {
    for (String s : List.of(
      "connect",
      "connect_error",
      "disconnect",
      "disconnecting",
      "newListener",
      "removeListener",
      "bad name",
      "",
      "x".repeat(101)
    ))
      assertThrows(Exception.class, () -> SocketIoSession.event(s));
    for (String s : List.of("echo", "order:updated", "a.b_c-1")) SocketIoSession.event(s);
  }

  @Test
  void configAndAuthRejectBeforeConnect() throws Exception {
    Path p = Files.createTempDirectory("intend-sio-guard-");
    try (Engine engine = new Engine(new Store(p))) {
      ObjectNode r = request();
      for (String config : List.of(
        "{\"events\":[\"connect\"]}",
        "{\"path\":\"/../x\"}",
        "{\"events\":42}",
        "{\"unknown\":true}"
      )) {
        r.put("body", config);
        SocketIoSession session = new SocketIoSession(engine.new Run(r));
        assertThrows(Exception.class, () -> session.execute(r, Map.of(), Map.of()));
        assertNull(session.socket);
        session.close();
      }
      r.put("body", "{}");
      ((ObjectNode) r.path("auth")).put("kind", "basic");
      SocketIoSession session = new SocketIoSession(engine.new Run(r));
      assertThrows(Exception.class, () -> session.execute(r, Map.of(), Map.of()));
      assertNull(session.socket);
      session.close();
    }
  }
}
