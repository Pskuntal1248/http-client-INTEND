package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.concurrent.*;

public final class Main {

  static final int MAX = 24 * 1024 * 1024;
  static final int MAX_RESPONSE = 30 * 1024 * 1024;

  static byte[] responseBytes(ObjectNode result) throws IOException {
    byte[] bytes = Json.M.writeValueAsBytes(result);
    if (bytes.length > MAX_RESPONSE) {
      ObjectNode error = Json.obj()
        .put("ok", false)
        .put(
          "error",
          "Serialized response exceeds 30 MB transport limit. No command was retried; inspect state before repeating a write."
        );
      error.set("id", result.path("id"));
      bytes = Json.M.writeValueAsBytes(error);
    }
    return bytes;
  }

  public static void main(String[] args) throws Exception {
    if (args.length > 0 && args[0].equals("account-service")) {
      String configuration = System.getenv("INTEND_ACCOUNT_CONFIG");
      Json.require(configuration != null, "Set explicit INTEND_ACCOUNT_CONFIG path");
      Path config = Path.of(configuration);
      Json.require(Files.size(config) < 65536, "Account config exceeds bound");
      AccountService service = new AccountService(
        Integer.parseInt(System.getenv().getOrDefault("INTEND_ACCOUNT_PORT", "4330")),
        Json.M.readTree(Files.readAllBytes(config))
      );
      java.lang.Runtime.getRuntime().addShutdownHook(new Thread(service::close));
      service.start();
      System.err.println(
        "INTEND account development service listening on " +
          service.origin +
          ". Loopback only;not deployed acceptance."
      );
      return;
    }
    String root = System.getenv("INTEND_DATA");
    if (root == null || root.isBlank()) throw new IllegalArgumentException(
      "INTEND_DATA must explicitly select the data directory"
    );
    Runtime runtime = new Runtime(Path.of(root));
    java.lang.Runtime.getRuntime().addShutdownHook(new Thread(runtime::close));
    if (args.length > 0 && args[0].equals("cli")) {
      int status;
      try {
        status = Cli.run(runtime, args, System.in, System.out, System.err);
      } finally {
        runtime.close();
      }
      if (status != 0) System.exit(status);
      return;
    }
    if (args.length > 0 && args[0].equals("gateway")) {
      gateway(runtime);
      return;
    }
    BufferedInputStream input = new BufferedInputStream(System.in);
    Object lock = new Object();
    ExecutorService commands = new ThreadPoolExecutor(
      4,
      8,
      30,
      TimeUnit.SECONDS,
      new ArrayBlockingQueue<>(64),
      new ThreadPoolExecutor.AbortPolicy()
    );
    // Each framed line is capped before decoding; stdout is reserved for protocol responses.
    try {
      for (;;) {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        int c;
        boolean oversized = false;
        while ((c = input.read()) != -1 && c != '\n') {
          if (line.size() >= MAX) {
            oversized = true;
            continue;
          }
          line.write(c);
        }
        if (c == -1 && line.size() == 0) break;
        JsonNode request;
        try {
          if (oversized) throw new IOException("oversized");
          request = Json.M.readTree(line.toByteArray());
          Json.require(
            request != null && request.isObject() && request.path("id").canConvertToLong(),
            "Invalid command frame"
          );
        } catch (Exception invalid) {
          ObjectNode rejected = Json.obj()
            .putNull("id")
            .put("ok", false)
            .put(
              "error",
              oversized
                ? "Command exceeds 24 MB. Frame discarded, nothing executed."
                : "Invalid JSON command frame. Nothing executed."
            );
          writeFrame(lock, rejected);
          if (c == -1) break;
          continue;
        }
        try {
          commands.submit(() -> writeFrame(lock, invoke(runtime, request)));
        } catch (RejectedExecutionException busy) {
          ObjectNode rejected = Json.obj()
            .put("ok", false)
            .put("error", "Runtime command queue full. Nothing queued; no automatic retry.");
          rejected.set("id", request.path("id"));
          writeFrame(lock, rejected);
        }
      }
    } finally {
      runtime.close();
      commands.shutdownNow();
    }
  }

  static void writeFrame(Object lock, ObjectNode result) {
    synchronized (lock) {
      try {
        System.out.write(responseBytes(result));
        System.out.write(10);
        System.out.flush();
      } catch (IOException failure) {
        System.err.println("Runtime response transport write failed");
      }
    }
  }

  static ObjectNode invoke(Runtime runtime, JsonNode request) {
    ObjectNode result = Json.obj();
    result.set("id", request.path("id"));
    try {
      String name = Json.text(request, "command");
      JsonNode args = request.path("args");
      String token = request.path("sessionToken").isTextual()
        ? Json.text(request, "sessionToken")
        : null;
      JsonNode value;
      if (name.equals("is_idle")) value = Json.M.getNodeFactory().booleanNode(runtime.idle(token));
      else value = runtime.dispatch(name, args, token);
      result.put("ok", true).set("value", value);
    } catch (Exception e) {
      String error =
        e instanceof IllegalArgumentException
          ? e.getMessage()
          : e instanceof java.nio.file.AccessDeniedException
            ? "Local storage access denied"
            : e instanceof IOException
              ? "Local storage or response data could not be read safely"
              : Engine.safeError(e);
      result.put("ok", false).put("error", error);
    }
    return result;
  }

  static void gateway(Runtime runtime) throws Exception {
    String token = System.getenv("INTEND_DEV_TOKEN");
    Json.require(
      token != null && token.length() >= 24,
      "Use a random development token of at least 24 characters"
    );
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 4319), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    server.createContext("/command", exchange -> {
      try {
        String origin = exchange.getRequestHeaders().getFirst("Origin");
        if (!"http://localhost:1420".equals(origin) && !"http://127.0.0.1:1420".equals(origin)) {
          respond(exchange, 403, "Origin rejected", false);
          return;
        }
        exchange.getResponseHeaders().set("Access-Control-Allow-Origin", origin);
        exchange.getResponseHeaders().set("Vary", "Origin");
        if (exchange.getRequestMethod().equals("OPTIONS")) {
          exchange.getResponseHeaders().set("Access-Control-Allow-Methods", "POST");
          exchange
            .getResponseHeaders()
            .set("Access-Control-Allow-Headers", "Authorization, Content-Type");
          exchange.sendResponseHeaders(204, -1);
          return;
        }
        if (!exchange.getRequestMethod().equals("POST")) {
          respond(exchange, 405, "POST required", false);
          return;
        }
        String supplied = exchange.getRequestHeaders().getFirst("Authorization");
        if (
          supplied == null ||
          !java.security.MessageDigest.isEqual(
            ("Bearer " + token).getBytes(StandardCharsets.UTF_8),
            supplied.getBytes(StandardCharsets.UTF_8)
          )
        ) {
          respond(exchange, 401, "Token rejected", false);
          return;
        }
        byte[] bytes = exchange.getRequestBody().readNBytes(MAX + 1);
        if (bytes.length > MAX) {
          respond(exchange, 413, "Command exceeds 24 MB", false);
          return;
        }
        JsonNode result = invoke(runtime, Json.M.readTree(bytes));
        respond(
          exchange,
          result.path("ok").asBoolean() ? 200 : 400,
          result.path("ok").asBoolean()
            ? result.path("value").toString()
            : Json.text(result, "error"),
          result.path("ok").asBoolean()
        );
      } catch (Exception e) {
        respond(exchange, 400, "Invalid command payload", false);
      } finally {
        exchange.close();
      }
    });
    server.start();
    System.err.println("INTEND Java development gateway listening on loopback port 4319");
  }

  static void respond(HttpExchange e, int status, String body, boolean json) throws IOException {
    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
    if (bytes.length > MAX_RESPONSE) {
      status = 413;
      json = false;
      bytes = "Serialized response exceeds 30 MB transport limit. No command retried.".getBytes(
        StandardCharsets.UTF_8
      );
    }
    e.getResponseHeaders().set(
      "Content-Type",
      json ? "application/json" : "text/plain; charset=utf-8"
    );
    e.getResponseHeaders().set("Cache-Control", "no-store");
    e.sendResponseHeaders(status, bytes.length);
    e.getResponseBody().write(bytes);
  }
}
