package com.intend.runtime;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;

/** Fixed local values, generated once per execution. No expression evaluation. */
final class TemplateValues {

  private static final SecureRandom RANDOM = new SecureRandom();

  static Map<String, String> fresh() {
    Instant now = Instant.now();
    return Map.of(
      "uuid",
      UUID.randomUUID().toString(),
      "timestamp",
      Long.toString(now.getEpochSecond()),
      "timestampMs",
      Long.toString(now.toEpochMilli()),
      "isoTimestamp",
      now.toString(),
      "randomInt",
      Integer.toString(RANDOM.nextInt(1_000_000))
    );
  }
}
