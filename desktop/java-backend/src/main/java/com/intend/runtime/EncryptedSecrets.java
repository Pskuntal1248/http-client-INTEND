package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;

/** Local encrypted session-secret snapshot. Password is never saved. Not an OS keychain implementation. */
final class EncryptedSecrets {

  static final int ITERATIONS = 600_000;

  static byte[] key(String password, byte[] salt) throws Exception {
    Json.require(
      password.length() >= 12 && password.length() <= 1024,
      "Use an encryption password from 12 to 1,024 characters"
    );
    PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, ITERATIONS, 256);
    try {
      return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
    } finally {
      spec.clearPassword();
    }
  }

  static ObjectNode save(
    Store store,
    Map<String, String> secrets,
    String password
  ) throws Exception {
    Json.require(secrets.size() <= 1000, "Secret snapshot exceeds 1,000 values");
    byte[] salt = new byte[16],
      iv = new byte[12];
    SecureRandom random = new SecureRandom();
    random.nextBytes(salt);
    random.nextBytes(iv);
    byte[] k = key(password, salt);
    Map<String, String> persistent = new HashMap<>();
    secrets.forEach((name, value) -> {
      if (!name.startsWith("capture:")) persistent.put(name, value);
    });
    byte[] plain = Json.M.writeValueAsBytes(persistent);
    Json.require(plain.length <= 1024 * 1024, "Secret snapshot exceeds 1 MB");
    byte[] encrypted;
    try {
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(k, "AES"), new GCMParameterSpec(128, iv));
      cipher.updateAAD("intend-secrets-v1".getBytes(StandardCharsets.US_ASCII));
      encrypted = cipher.doFinal(plain);
    } finally {
      Arrays.fill(k, (byte) 0);
      Arrays.fill(plain, (byte) 0);
    }
    Base64.Encoder b = Base64.getEncoder();
    ObjectNode out = Json.obj()
      .put("format", "intend-secrets-v1")
      .put("iterations", ITERATIONS)
      .put("salt", b.encodeToString(salt))
      .put("iv", b.encodeToString(iv))
      .put("ciphertext", b.encodeToString(encrypted));
    Files.createDirectories(store.root);
    Path file = store.root.resolve("session-secrets.enc.json");
    Json.require(!Files.isSymbolicLink(file), "Secret file cannot be a symbolic link");
    Store.atomicMeta(file, out);
    return Json.obj()
      .put("count", persistent.size())
      .put(
        "message",
        "Encrypted local secret snapshot saved. Password is not saved. This is not your OS keychain."
      );
  }

  static Map<String, String> load(Store store, String password) throws Exception {
    Path file = store.root.resolve("session-secrets.enc.json");
    Json.require(
      !Files.isSymbolicLink(file) &&
        Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) &&
        Files.size(file) <= 2 * 1024 * 1024,
      "No safe encrypted secret snapshot for this project"
    );
    JsonNode n = Json.parse(Files.readString(file));
    Json.require(
      Json.text(n, "format").equals("intend-secrets-v1") &&
        n.path("iterations").asInt() == ITERATIONS,
      "Unsupported secret encryption format"
    );
    Base64.Decoder b = Base64.getDecoder();
    byte[] salt = b.decode(Json.text(n, "salt")),
      iv = b.decode(Json.text(n, "iv"));
    Json.require(salt.length == 16 && iv.length == 12, "Invalid encrypted secret metadata");
    byte[] k = key(password, salt),
      plain;
    try {
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(k, "AES"), new GCMParameterSpec(128, iv));
      cipher.updateAAD("intend-secrets-v1".getBytes(StandardCharsets.US_ASCII));
      plain = cipher.doFinal(b.decode(Json.text(n, "ciphertext")));
    } catch (AEADBadTagException e) {
      throw new IllegalArgumentException(
        "Password incorrect or encrypted snapshot altered. Nothing unlocked."
      );
    } finally {
      Arrays.fill(k, (byte) 0);
    }
    try {
      JsonNode data = Json.M.readTree(plain);
      Json.require(data.isObject() && data.size() <= 1000, "Invalid encrypted secrets");
      Map<String, String> out = new HashMap<>();
      var fields = data.fields();
      while (fields.hasNext()) {
        var p = fields.next();
        Json.require(
          p.getKey().length() <= 500 &&
            p.getValue().isTextual() &&
            p.getValue().asText().length() <= 65536,
          "Invalid secret value"
        );
        out.put(p.getKey(), p.getValue().asText());
      }
      return out;
    } finally {
      Arrays.fill(plain, (byte) 0);
    }
  }
}
