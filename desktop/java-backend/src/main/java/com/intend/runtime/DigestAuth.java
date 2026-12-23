package com.intend.runtime;

import java.net.URI;
import java.nio.charset.*;
import java.security.*;
import java.util.*;

/** One same-origin challenge exchange, no nonce cache or stale/password retries. RFC7616 qop=auth. */
final class DigestAuth {

  static Map<String, String> parse(String header) {
    Json.require(
      header.length() <= 16384 && header.regionMatches(true, 0, "Digest ", 0, 7),
      "Invalid Digest challenge"
    );
    String s = header.substring(7);
    Map<String, String> out = new LinkedHashMap<>();
    int i = 0;
    while (i < s.length()) {
      while (i < s.length() && (s.charAt(i) == ',' || Character.isWhitespace(s.charAt(i)))) i++;
      if (i == s.length()) break;
      int start = i;
      while (
          i < s.length() &&
          (Character.isLetterOrDigit(s.charAt(i)) || s.charAt(i) == '-' || s.charAt(i) == '_')
        )
        i++;
      Json.require(i > start, "Invalid Digest challenge attribute");
      String key = s.substring(start, i).toLowerCase(Locale.ROOT);
      while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++;
      Json.require(i < s.length() && s.charAt(i++) == '=', "Invalid Digest challenge assignment");
      while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++;
      StringBuilder value = new StringBuilder();
      if (i < s.length() && s.charAt(i) == '"') {
        i++;
        boolean closed = false;
        while (i < s.length()) {
          char c = s.charAt(i++);
          if (c == '"') {
            closed = true;
            break;
          }
          if (c == '\\') {
            Json.require(i < s.length(), "Invalid Digest escape");
            c = s.charAt(i++);
          }
          Json.require(c >= 32 && c != 127, "Invalid Digest control character");
          value.append(c);
        }
        Json.require(closed, "Unclosed Digest attribute");
      } else {
        int at = i;
        while (i < s.length() && s.charAt(i) != ',') i++;
        value.append(s.substring(at, i).trim());
      }
      while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++;
      Json.require(i == s.length() || s.charAt(i) == ',', "Invalid Digest separator");
      Json.require(out.putIfAbsent(key, value.toString()) == null, "Duplicate Digest attribute");
    }
    return out;
  }

  static String hash(String algorithm, String input, Charset charset) throws Exception {
    return HexFormat.of().formatHex(
      MessageDigest.getInstance(algorithm).digest(input.getBytes(charset))
    );
  }

  static String quote(String text) {
    Json.require(text.chars().allMatch(c -> c >= 32 && c != 127), "Invalid Digest quoted value");
    return "\"" + text.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
  }

  static String authorization(
    String challenge,
    String method,
    URI uri,
    String username,
    String password,
    String cnonce
  ) throws Exception {
    Map<String, String> p = parse(challenge);
    Json.require(
      p
        .keySet()
        .stream()
        .allMatch(k ->
          Set.of(
            "realm",
            "nonce",
            "opaque",
            "algorithm",
            "qop",
            "stale",
            "charset",
            "userhash",
            "domain"
          ).contains(k)
        ),
      "Unsupported Digest directive"
    );
    Json.require(
      !username.isBlank() && !username.contains(":") && cnonce.matches("[A-Za-z0-9/+._-]{1,128}"),
      "Invalid Digest username or cnonce"
    );
    String realm = p.get("realm"),
      nonce = p.get("nonce");
    Json.require(
      realm != null && nonce != null && !nonce.isEmpty(),
      "Digest challenge needs realm and nonce"
    );
    String algorithm = p.getOrDefault("algorithm", "MD5").toUpperCase(Locale.ROOT);
    boolean session = algorithm.endsWith("-SESS");
    String base = session ? algorithm.substring(0, algorithm.length() - 5) : algorithm;
    Json.require(
      Set.of("MD5", "SHA-256", "SHA-512-256").contains(base),
      "Unsupported Digest algorithm"
    );
    String javaAlgorithm = base.equals("SHA-512-256") ? "SHA-512/256" : base;
    Json.require(
      !p.containsKey("userhash") || p.get("userhash").equalsIgnoreCase("false"),
      "Digest userhash is not supported"
    );
    String encoding = p.getOrDefault("charset", "");
    Json.require(
      encoding.isEmpty() || encoding.equalsIgnoreCase("UTF-8"),
      "Unsupported Digest charset"
    );
    Charset charset = encoding.isEmpty() ? StandardCharsets.ISO_8859_1 : StandardCharsets.UTF_8;
    Json.require(
      password.chars().allMatch(c -> c >= 32 && c != 127) &&
        charset.newEncoder().canEncode(username + ":" + realm + ":" + password),
      "Digest credentials need server UTF-8 charset support"
    );
    boolean qop = p.containsKey("qop");
    if (qop) Json.require(
      Arrays.stream(p.get("qop").split(",")).anyMatch(x -> x.trim().equalsIgnoreCase("auth")),
      "Digest auth-int-only challenge is not supported"
    );
    String path = uri.getRawPath();
    if (path == null || path.isEmpty()) path = "/";
    if (uri.getRawQuery() != null) path += "?" + uri.getRawQuery();
    String ha1 = hash(javaAlgorithm, username + ":" + realm + ":" + password, charset);
    if (session) ha1 = hash(javaAlgorithm, ha1 + ":" + nonce + ":" + cnonce, charset);
    String ha2 = hash(javaAlgorithm, method + ":" + path, charset);
    String response = hash(
      javaAlgorithm,
      ha1 + ":" + nonce + ":" + (qop ? "00000001:" + cnonce + ":auth:" : "") + ha2,
      charset
    );
    String result =
      "Digest username=" +
      quote(username) +
      ", realm=" +
      quote(realm) +
      ", nonce=" +
      quote(nonce) +
      ", uri=" +
      quote(path) +
      ", response=" +
      quote(response) +
      ", algorithm=" +
      algorithm;
    if (p.containsKey("opaque")) result += ", opaque=" + quote(p.get("opaque"));
    if (qop) result += ", qop=auth, nc=00000001, cnonce=" + quote(cnonce);
    else if (session) result += ", cnonce=" + quote(cnonce);
    return result;
  }

  static String authorization(
    String challenge,
    String method,
    URI uri,
    String username,
    String password
  ) throws Exception {
    byte[] bytes = new byte[16];
    new SecureRandom().nextBytes(bytes);
    return authorization(
      challenge,
      method,
      uri,
      username,
      password,
      HexFormat.of().formatHex(bytes)
    );
  }
}
