package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Explicit HS256 only. No algorithm negotiation, remote key discovery or unsigned tokens. */
final class Jwt {

  static String sign(String claims, String secret) throws Exception {
    Json.require(
      secret.getBytes(StandardCharsets.UTF_8).length >= 32,
      "HS256 requires a signing secret of at least 32 bytes"
    );
    Json.require(claims.length() <= 65536, "JWT claims exceed 64 KB");
    JsonNode payload = Json.parse(claims);
    Json.require(payload.isObject(), "JWT claims must be a JSON object");
    String first = encode(
        Json.M.writeValueAsBytes(Json.obj().put("alg", "HS256").put("typ", "JWT"))
      ),
      second = encode(Json.M.writeValueAsBytes(payload));
    String signing = first + "." + second;
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return signing + "." + encode(mac.doFinal(signing.getBytes(StandardCharsets.US_ASCII)));
  }

  static String encode(byte[] bytes) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }
}
