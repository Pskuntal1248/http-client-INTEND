package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class EncryptedSecretsTest {

  @TempDir
  Path temp;

  @Test
  void authenticatedEncryptionRoundtripAndWrongPasswordFails() throws Exception {
    Store store = new Store(temp);
    String password = "fixture-password-long";
    EncryptedSecrets.save(store, Map.of("request:x:auth", "VERY_PRIVATE"), password);
    String bytes = Files.readString(temp.resolve("session-secrets.enc.json"));
    assertFalse(bytes.contains("VERY_PRIVATE"));
    assertFalse(bytes.contains(password));
    assertEquals("VERY_PRIVATE", EncryptedSecrets.load(store, password).get("request:x:auth"));
    assertThrows(Exception.class, () -> EncryptedSecrets.load(store, "wrong-password-long"));
    String previous = bytes;
    EncryptedSecrets.save(store, Map.of("request:x:auth", "VERY_PRIVATE"), password);
    assertNotEquals(previous, Files.readString(temp.resolve("session-secrets.enc.json")));
  }

  @Test
  void tamperFailsAndWeakPasswordNeverWrites() throws Exception {
    Store store = new Store(temp);
    assertThrows(Exception.class, () -> EncryptedSecrets.save(store, Map.of(), "short"));
    assertFalse(Files.exists(temp.resolve("session-secrets.enc.json")));
    EncryptedSecrets.save(store, Map.of("x", "secret"), "fixture-password-long");
    Path file = temp.resolve("session-secrets.enc.json");
    var data = (com.fasterxml.jackson.databind.node.ObjectNode) Json.parse(Files.readString(file));
    byte[] cipher = Base64.getDecoder().decode(Json.text(data, "ciphertext"));
    cipher[0] ^= 1;
    data.put("ciphertext", Base64.getEncoder().encodeToString(cipher));
    Files.writeString(file, data.toString());
    assertThrows(Exception.class, () -> EncryptedSecrets.load(store, "fixture-password-long"));
  }
}
