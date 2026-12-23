package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class SecretConcurrencyTest {

  @TempDir
  Path temp;

  @Test
  void encryptedCredentialWorkDoesNotHoldGlobalLockAndGuardsSession() throws Exception {
    try (Runtime rt = new Runtime(temp)) {
      String token = Json.text(rt.dispatch("load_workspace", Json.obj(), null), "sessionToken");
      var pool = Executors.newSingleThreadExecutor();
      try {
        Future<?> saving = pool.submit(() -> {
          try {
            return rt.dispatch(
              "save_encrypted_secrets",
              Json.obj().put("password", "a-long-test-password"),
              token
            );
          } catch (Exception e) {
            throw new RuntimeException(e);
          }
        });
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(2);
        while (!rt.secretBusy && System.nanoTime() < deadline) Thread.onSpinWait();
        assertTrue(rt.secretBusy);
        assertFalse(rt.idle(token));
        assertTrue(
          rt.dispatch("runtime_status", Json.obj(), token).path("secretsBusy").asBoolean()
        );
        assertThrows(Exception.class, () -> rt.dispatch("load_workspace", Json.obj(), null));
        assertThrows(Exception.class, () -> rt.dispatch("clear_session", Json.obj(), token));
        saving.get(10, TimeUnit.SECONDS);
        assertTrue(rt.idle(token));
      } finally {
        pool.shutdownNow();
      }
    }
  }
}
