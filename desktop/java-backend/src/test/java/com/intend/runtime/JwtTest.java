package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.*;

class JwtTest {

  @Test
  void matchesIndependentHmacVector() throws Exception {
    String token = Jwt.sign(
      "{\"sub\":\"1234567890\",\"name\":\"John Doe\",\"iat\":1516239022}",
      "your-256-bit-secret-your-256-bit-secret"
    );
    assertEquals(
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.VYlj4RAy1KiLE50Q7PnSDHzSeMgCHQS1EFkEYVVJnbw",
      token
    );
    String[] parts = token.split("\\.");
    assertEquals(3, parts.length);
    assertEquals(
      "HS256",
      Json.parse(new String(Base64.getUrlDecoder().decode(parts[0])))
        .path("alg")
        .asText()
    );
    assertEquals(
      "1234567890",
      Json.parse(new String(Base64.getUrlDecoder().decode(parts[1])))
        .path("sub")
        .asText()
    );
    assertEquals(
      token,
      Jwt.sign(
        "{\"sub\":\"1234567890\",\"name\":\"John Doe\",\"iat\":1516239022}",
        "your-256-bit-secret-your-256-bit-secret"
      )
    );
    assertNotEquals(
      token,
      Jwt.sign("{\"sub\":\"other\"}", "your-256-bit-secret-your-256-bit-secret")
    );
  }

  @Test
  void rejectsWeakKeysAndNonObjectClaims() {
    assertThrows(Exception.class, () -> Jwt.sign("{}", "short"));
    assertThrows(Exception.class, () -> Jwt.sign("[]", "a".repeat(32)));
    assertThrows(Exception.class, () -> Jwt.sign("broken", "a".repeat(32)));
  }
}
