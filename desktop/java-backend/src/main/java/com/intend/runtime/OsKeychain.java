package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.github.javakeyring.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.*;

/** Explicit request-auth storage only. No automatic probe, read, credential listing or file fallback. */
final class OsKeychain {

  static final String SERVICE = "INTEND request credentials v1";

  interface Backend extends AutoCloseable {
    void put(String account, String value) throws Exception;
    String get(String account) throws Exception;
    void delete(String account) throws Exception;
    String name();

    default void close() throws Exception {}
  }

  static Backend nativeBackend() throws Exception {
    Keyring k = Keyring.create();
    return new Backend() {
      public void put(String a, String v) throws Exception {
        k.setPassword(SERVICE, a, v);
      }

      public String get(String a) throws Exception {
        return k.getPassword(SERVICE, a);
      }

      public void delete(String a) throws Exception {
        k.deletePassword(SERVICE, a);
      }

      public String name() {
        return k.getKeyringStorageType().name();
      }

      public void close() throws Exception {
        k.close();
      }
    };
  }

  static String hash(String text) throws Exception {
    return HexFormat.of().formatHex(
      MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8))
    );
  }

  static String account(Path project, String requestId) throws Exception {
    Json.require(!requestId.isBlank() && requestId.length() <= 200, "Invalid request ID");
    return hash(project.toAbsolutePath().normalize() + "\n" + requestId);
  }

  static String binding(JsonNode request) throws Exception {
    Json.validateRequest(request);
    String url = Json.text(request, "url");
    Json.require(
      !url.contains("{{"),
      "OS-keychain credentials require a literal destination URL; template/environment destinations need separate manual review"
    );
    Json.url(url, false);
    String kind = Json.text(request.path("auth"), "kind");
    Json.require(
      Set.of("basic", "bearer", "apiKey", "jwt", "digest", "awsSigV4", "plugin").contains(kind),
      "OS keychain supports manual request authentication only; not OAuth token lifetimes or refresh state"
    );
    ObjectNode auth = request.path("auth").deepCopy();
    auth.remove("secret");
    Json.require(
      !auth.toString().contains("{{"),
      "Keychain auth settings must be literal, without environment templates"
    );
    ObjectNode data = Json.obj()
      .put("url", Json.text(request, "url"))
      .put("protocol", Json.text(request, "protocol"));
    data.set("auth", auth);
    data.set("proxy", request.path("proxy"));
    return hash(data.toString());
  }

  static void enforce(JsonNode request, Map<String, String> secrets) throws Exception {
    String key = "request:" + Json.text(request, "id") + ":auth";
    String expected = secrets.get(key + "KeychainBinding");
    if (expected != null) Json.require(
      expected.equals(binding(request)),
      "Keychain-loaded credential is bound to different destination/auth/proxy settings. Restore them or explicitly clear and replace the authentication secret. No request sent."
    );
  }

  static ObjectNode perform(
    Backend backend,
    Path project,
    Map<String, String> secrets,
    JsonNode request,
    String action
  ) throws Exception {
    Json.require(Set.of("save", "load", "delete").contains(action), "Unknown keychain action");
    String id = Json.text(request, "id"),
      account = account(project, id),
      bind = binding(request),
      key = "request:" + id + ":auth";
    switch (action) {
      case "save" -> {
        String value = secrets.getOrDefault(key, "");
        Json.require(
          !value.isEmpty() && value.length() <= 65536,
          "Enter a nonempty authentication secret before saving it"
        );
        String encoded = Json.obj()
          .put("format", "intend-auth-v1")
          .put("binding", bind)
          .put("secret", value)
          .toString();
        Json.require(
          encoded.getBytes(StandardCharsets.UTF_8).length <= 2400,
          "Credential exceeds portable OS-keychain limit (2,400 encoded bytes)"
        );
        backend.put(account, encoded);
      }
      case "load" -> {
        String encoded = backend.get(account);
        Json.require(
          encoded != null && encoded.length() <= 10000,
          "No stored authentication credential for this project/request"
        );
        JsonNode stored = Json.parse(encoded);
        Json.require(
          Json.text(stored, "format").equals("intend-auth-v1") &&
            Json.text(stored, "binding").equals(bind),
          "Stored credential destination or authentication settings differ. Restore the reviewed settings or save a new credential."
        );
        String value = Json.text(stored, "secret");
        Json.require(!value.isEmpty() && value.length() <= 65536, "Invalid stored credential");
        secrets.put(key, value);
        secrets.put(key + "KeychainBinding", bind);
        secrets.remove(key + "Expires");
      }
      case "delete" -> backend.delete(account);
    }
    return Json.obj()
      .put("backend", backend.name())
      .put(
        "message",
        switch (action) {
          case "save" -> "Authentication credential saved to OS keychain. Nothing sent.";
          case "load" -> "Authentication credential loaded into Java session only. No secret returned to interface.";
          default -> "Stored keychain credential deleted. Current session value is unchanged; clear it separately if needed.";
        }
      );
  }
}
