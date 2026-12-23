package com.intend.runtime;

import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.*;

final class RemoteImport {

  static ObjectNode fetch(String address, boolean approved) throws Exception {
    Json.require(approved, "Confirm the source URL before fetching collection data");
    return fetchAuthorized(address, "", "");
  }

  static ObjectNode fetchAuthorized(String address, String key, String value) throws Exception {
    URI uri = Json.url(address, false);
    Json.require(
      uri.getScheme().equals("https") ||
        java.util.Set.of("localhost", "127.0.0.1", "[::1]").contains(uri.getHost()),
      "Collection URL must use HTTPS, except a local development fixture"
    );
    Json.require(address.length() <= 8192, "URL too long");
    HttpClient client = HttpClient.newBuilder()
      .connectTimeout(Duration.ofSeconds(10))
      .followRedirects(HttpClient.Redirect.NEVER)
      .build();
    HttpRequest.Builder builder = HttpRequest.newBuilder(uri)
      .timeout(Duration.ofSeconds(20))
      .header("Accept", "application/json, application/yaml, text/yaml, text/plain")
      .GET();
    if (!key.isEmpty()) builder.header(key, value);
    HttpRequest request = builder.build();
    HttpResponse<InputStream> response = client.send(
      request,
      HttpResponse.BodyHandlers.ofInputStream()
    );
    try (InputStream body = response.body()) {
      Json.require(
        response.statusCode() == 200,
        "Collection URL did not return HTTP 200. Redirects are not followed."
      );
      var timer = Executors.newSingleThreadScheduledExecutor();
      var deadline = timer.schedule(
        () -> {
          try {
            body.close();
          } catch (IOException ignored) {}
        },
        20,
        TimeUnit.SECONDS
      );
      try {
        byte[] bytes = body.readNBytes(20 * 1024 * 1024 + 1);
        Json.require(bytes.length <= 20 * 1024 * 1024, "Collection download exceeds 20 MB");
        String text = StandardCharsets.UTF_8.newDecoder()
          .decode(java.nio.ByteBuffer.wrap(bytes))
          .toString();
        return Json.obj()
          .put("source", uri.toString())
          .put("text", text)
          .put(
            "message",
            "Downloaded for import review only. No imported request or script executed; redirects not followed."
          );
      } finally {
        deadline.cancel(false);
        timer.shutdownNow();
      }
    }
  }
}
