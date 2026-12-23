package com.intend.runtime;

import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.SecretKeySpec;

/** Header-only SigV4 for simple canonical non-S3 HTTP paths. No credential discovery. */
final class AwsSigV4 {

  static String hex(byte[] b) {
    return HexFormat.of().formatHex(b);
  }

  static String hash(byte[] b) throws Exception {
    return hex(MessageDigest.getInstance("SHA-256").digest(b));
  }

  static byte[] mac(byte[] key, String s) throws Exception {
    Mac m = Mac.getInstance("HmacSHA256");
    m.init(new SecretKeySpec(key, "HmacSHA256"));
    return m.doFinal(s.getBytes(StandardCharsets.UTF_8));
  }

  static String encoded(String s) {
    StringBuilder out = new StringBuilder();
    for (byte b : s.getBytes(StandardCharsets.UTF_8)) {
      int v = b & 255;
      if (
        (v >= 65 && v <= 90) ||
        (v >= 97 && v <= 122) ||
        (v >= 48 && v <= 57) ||
        "-_.~".indexOf(v) >= 0
      ) out.append((char) v);
      else out
        .append('%')
        .append("0123456789ABCDEF".charAt(v >> 4))
        .append("0123456789ABCDEF".charAt(v & 15));
    }
    return out.toString();
  }

  static void sign(
    URI uri,
    String method,
    byte[] payload,
    Map<String, String> headers,
    String access,
    String secret,
    String region,
    String service,
    String session,
    Instant now
  ) throws Exception {
    Json.require(
      access.matches("[A-Za-z0-9]{8,128}") && secret.length() >= 8 && secret.length() <= 1024,
      "Enter valid session AWS access/secret keys"
    );
    Json.require(
      region.matches("[a-z0-9-]{1,64}") &&
        service.matches("[a-z0-9-]{1,64}") &&
        !Set.of("s3", "s3-object-lambda", "s3-outposts").contains(service),
      "Region/service required; S3 signing is not supported"
    );
    Json.require(
      uri.getHost().matches("[A-Za-z0-9.-]+"),
      "AWS subset supports DNS/IPv4 hosts only"
    );
    String path = uri.getRawPath();
    if (path.isEmpty()) path = "/";
    Json.require(
      path.matches("/[A-Za-z0-9_~./-]*") &&
        !path.contains("//") &&
        Arrays.stream(path.split("/", -1)).noneMatch(p -> p.equals(".") || p.equals("..")),
      "AWS subset requires unescaped simple normalized path without dot/repeated segments"
    );
    List<String[]> query = new ArrayList<>();
    String raw = uri.getRawQuery();
    if (raw != null) for (String pair : raw.split("&", -1)) {
      Json.require(
        !pair.isEmpty() && !pair.contains("+"),
        "AWS query cannot contain empty rows or literal plus; percent-encode plus/space"
      );
      String[] kv = pair.split("=", 2);
      String key = URLDecoder.decode(kv[0], StandardCharsets.UTF_8),
        value = kv.length == 2 ? URLDecoder.decode(kv[1], StandardCharsets.UTF_8) : "";
      Json.require(
        !key.toLowerCase(Locale.ROOT).startsWith("x-amz-"),
        "Presigned AWS queries are not supported"
      );
      Json.require(
        !key.contains("\uFFFD") && !value.contains("\uFFFD"),
        "AWS query must be valid UTF8"
      );
      query.add(new String[] { encoded(key), encoded(value) });
    }
    query.sort(Comparator.<String[], String>comparing(a -> a[0]).thenComparing(a -> a[1]));
    String canonicalQuery = String.join(
      "&",
      query
        .stream()
        .map(a -> a[0] + "=" + a[1])
        .toList()
    );
    Set<String> forbidden = Set.of(
      "authorization",
      "host",
      "content-length",
      "connection",
      "expect",
      "upgrade",
      "user-agent",
      "transfer-encoding",
      "te",
      "trailer",
      "proxy-authorization",
      "proxy-authenticate",
      "x-amz-date",
      "x-amz-security-token",
      "x-amz-content-sha256",
      "x-amz-region-set"
    );
    for (String key : headers.keySet())
      Json.require(
        key.equals(key.toLowerCase(Locale.ROOT)) && !forbidden.contains(key),
        "AWS signing conflicts with reserved/transport header"
      );
    String timestamp = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
        .withZone(ZoneOffset.UTC)
        .format(now),
      date = timestamp.substring(0, 8);
    headers.put("x-amz-date", timestamp);
    if (!session.isEmpty()) {
      Json.require(
        session.length() <= 65536 && !session.contains("\r") && !session.contains("\n"),
        "Invalid AWS session token"
      );
      headers.put("x-amz-security-token", session);
    }
    TreeMap<String, String> signed = new TreeMap<>(headers);
    String host = uri.getHost().toLowerCase(Locale.ROOT);
    if (
      uri.getPort() != -1 &&
      !(
        (uri.getScheme().equals("https") && uri.getPort() == 443) ||
        (uri.getScheme().equals("http") && uri.getPort() == 80)
      )
    ) host += ":" + uri.getPort();
    signed.put("host", host);
    StringBuilder canonicalHeaders = new StringBuilder();
    for (var e : signed.entrySet())
      canonicalHeaders
        .append(e.getKey())
        .append(':')
        .append(e.getValue().trim().replaceAll("[ \\t]+", " "))
        .append('\n');
    String names = String.join(";", signed.keySet()),
      scope = date + "/" + region + "/" + service + "/aws4_request";
    String canonical =
      method +
      "\n" +
      path +
      "\n" +
      canonicalQuery +
      "\n" +
      canonicalHeaders +
      "\n" +
      names +
      "\n" +
      hash(payload);
    String toSign =
      "AWS4-HMAC-SHA256\n" +
      timestamp +
      "\n" +
      scope +
      "\n" +
      hash(canonical.getBytes(StandardCharsets.UTF_8));
    byte[] key = mac(
      mac(mac(mac(("AWS4" + secret).getBytes(StandardCharsets.UTF_8), date), region), service),
      "aws4_request"
    );
    String signature = hex(mac(key, toSign));
    Arrays.fill(key, (byte) 0);
    headers.put(
      "authorization",
      "AWS4-HMAC-SHA256 Credential=" +
        access +
        "/" +
        scope +
        ", SignedHeaders=" +
        names +
        ", Signature=" +
        signature
    );
  }
}
