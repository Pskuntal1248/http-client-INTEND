package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;

/** Local public-client loopback capture. Never opens a browser or exchanges a token automatically. */
final class PkceLoopback {

  final PkceOAuth owner;
  final Map<String, Listener> listeners = new HashMap<>();

  PkceLoopback(PkceOAuth p) {
    owner = p;
  }

  final class Listener {

    HttpServer server;
    ScheduledFuture<?> expiry;
    String id, path, redirect, state, callback;
    int bad;
    boolean closed;

    void stop() {
      if (server != null) server.stop(0);
      closed = true;
    }

    void dispose() {
      stop();
      if (expiry != null) expiry.cancel(false);
    }
  }

  synchronized JsonNode start(JsonNode args) throws Exception {
    Json.require(listeners.size() < 5, "Loopback listener limit5;cancel old flows");
    Listener l = new Listener();
    l.path = "/intend-pkce/" + PkceOAuth.random();
    l.server = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 4);
    l.server.setExecutor(owner.engine.workers);
    l.redirect = "http://127.0.0.1:" + l.server.getAddress().getPort() + l.path;
    try {
      var input = ((com.fasterxml.jackson.databind.node.ObjectNode) args).deepCopy();
      input.put("redirectUri", l.redirect);
      JsonNode flow = owner.start(input);
      l.id = Json.text(flow, "id");
      synchronized (owner) {
        l.state = owner.flows.get(l.id).state();
      }
      l.server.createContext("/", x -> receive(l, x));
      l.server.start();
      l.expiry = owner.engine.timer.schedule(() -> expire(l), 10, TimeUnit.MINUTES);
      listeners.put(l.id, l);
      ((com.fasterxml.jackson.databind.node.ObjectNode) flow)
        .put("redirectUri", l.redirect)
        .put("loopback", true)
        .put(
          "note",
          "Listener bound only to127.0.0.1,ephemeral port,random callback path,10minute expiry. Register this exact public-client loopback redirect with provider first. Open authorization URL yourself. Callback capture never exchanges tokens;explicit exchange review still required."
        );
      return flow;
    } catch (Exception e) {
      l.dispose();
      throw e;
    }
  }

  void receive(Listener l, HttpExchange x) {
    int status = 400;
    String message = "Callback refused. Return to INTEND.";
    try {
      String host = x.getRequestHeaders().getFirst("Host"),
        expected = "127.0.0.1:" + l.server.getAddress().getPort();
      Json.require(
        x.getRequestMethod().equals("GET") &&
          expected.equals(host) &&
          x.getRemoteAddress().getAddress().isLoopbackAddress() &&
          x.getRequestURI().getRawPath().equals(l.path),
        "Callback refused"
      );
      URI u = x.getRequestURI();
      Map<String, String> query = PkceOAuth.query(u);
      Json.require(
        query.getOrDefault("state", "").length() <= 500 &&
          MessageDigest.isEqual(
            l.state.getBytes(StandardCharsets.UTF_8),
            query.getOrDefault("state", "").getBytes(StandardCharsets.UTF_8)
          ),
        "Callback refused"
      );
      Json.require(
        query.containsKey("error") || !query.getOrDefault("code", "").isBlank(),
        "Callback refused"
      );
      synchronized (this) {
        Json.require(
          listeners.get(l.id) == l && !l.closed && l.callback == null && !owner.engine.closed,
          "Callback refused"
        );
        l.callback = l.redirect + "?" + u.getRawQuery();
      }
      status = 200;
      message =
        "Authorization response received. Return to INTEND to review the token exchange. No token has been requested.";
    } catch (Exception ignored) {
      synchronized (this) {
        l.bad++;
      }
    }
    try {
      byte[] data = message.getBytes(StandardCharsets.UTF_8);
      x.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
      x.getResponseHeaders().set("Cache-Control", "no-store");
      x.getResponseHeaders().set(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'"
      );
      x.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
      x.sendResponseHeaders(status, data.length);
      x.getResponseBody().write(data);
    } catch (Exception ignored) {
    } finally {
      x.close();
      synchronized (this) {
        if (l.callback != null || l.bad >= 20) l.stop();
      }
    }
  }

  synchronized JsonNode poll(String id) {
    Listener l = listeners.get(id);
    Json.require(l != null, "Loopback flow missing/expired");
    return Json.obj()
      .put("received", l.callback != null)
      .put("closed", l.closed)
      .put("redirectUri", l.redirect)
      .put(
        "note",
        l.callback != null
          ? "Callback captured privately. Explicit token exchange review required."
          : l.closed
            ? "Listener stopped after rejected callback limit. Cancel and start again."
            : "Waiting locally;no token exchange or API request."
      );
  }

  synchronized String callback(String id) {
    Listener l = listeners.get(id);
    Json.require(l != null && l.callback != null, "No verified loopback callback received");
    return l.callback;
  }

  void expire(Listener l) {
    synchronized (this) {
      if (listeners.remove(l.id) != l) return;
      l.callback = null;
      l.dispose();
    }
    owner.cancel(l.id);
  }

  synchronized void cancel(String id) {
    Listener l = listeners.remove(id);
    if (l != null) {
      l.callback = null;
      l.dispose();
    }
  }

  synchronized void clear() {
    for (Listener l : listeners.values()) {
      l.callback = null;
      l.dispose();
    }
    listeners.clear();
  }
}
