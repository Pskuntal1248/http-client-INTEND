package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.*;
import java.util.*;

/** Opt-in origin/port-bound host-only subset. No automatic response capture or disk persistence. */
final class SessionCookies {

  record Cookie(
    String origin,
    String name,
    String value,
    String path,
    boolean secure,
    boolean httpOnly,
    long expires,
    long order
  ) {}

  final Map<String, Cookie> entries = new LinkedHashMap<>();
  long order;

  static String origin(URI u) {
    return (
      u.getScheme() +
      "://" +
      u.getHost().toLowerCase(Locale.ROOT) +
      ":" +
      (u.getPort() == -1 ? (u.getScheme().equals("https") ? 443 : 80) : u.getPort())
    );
  }

  synchronized ObjectNode importResponse(URI u, JsonNode headers) {
    List<Cookie> parsed = new ArrayList<>();
    for (JsonNode row : headers)
      if (Json.text(row, "key").equalsIgnoreCase("set-cookie")) {
        String line = Json.text(row, "value");
        Json.require(
          line.length() <= 4096 && line.chars().allMatch(c -> c >= 32 && c <= 126),
          "Cookie exceedsASCII/4KBsubset"
        );
        String[] parts = line.split(";", -1);
        String[] nv = parts[0].trim().split("=", 2);
        Json.require(
          nv.length == 2 &&
            nv[0].matches("[!#$%&'*+.^_`|~0-9A-Za-z-]+") &&
            nv[1].matches("[!#-+:->-\\[\\]-~]*"),
          "Unsupported cookie name/value syntax"
        );
        String path = u.getRawPath();
        path =
          path == null || !path.startsWith("/") || path.lastIndexOf('/') <= 0
            ? "/"
            : path.substring(0, path.lastIndexOf('/'));
        boolean secure = false,
          httpOnly = false;
        long expires = Long.MAX_VALUE;
        Set<String> seen = new HashSet<>();
        for (int i = 1; i < parts.length; i++) {
          String[] a = parts[i].trim().split("=", 2);
          String key = a[0].toLowerCase(Locale.ROOT);
          Json.require(seen.add(key), "Duplicate cookie attribute");
          switch (key) {
            case "path" -> {
              Json.require(
                a.length == 2 && a[1].startsWith("/") && a[1].length() <= 1024,
                "Cookie Path required"
              );
              path = a[1];
            }
            case "secure" -> {
              Json.require(a.length == 1, "Invalid Secure");
              secure = true;
            }
            case "httponly" -> {
              Json.require(a.length == 1, "Invalid HttpOnly");
              httpOnly = true;
            }
            case "max-age" -> {
              Json.require(
                a.length == 2 && a[1].matches("-?[0-9]{1,9}"),
                "Max-Age boundedseconds required"
              );
              long seconds = Long.parseLong(a[1]);
              expires = seconds <= 0 ? 0 : System.currentTimeMillis() + seconds * 1000;
            }
            case "samesite" -> {
              Json.require(
                a.length == 2 &&
                  Set.of("strict", "lax", "none").contains(a[1].toLowerCase(Locale.ROOT)),
                "Invalid SameSite"
              );
            }
            default -> throw new IllegalArgumentException(
              "Cookie subset refuses Domain/Expires/unknown attributes. No cookies imported."
            );
          }
        }
        Json.require(
          !secure || u.getScheme().equals("https"),
          "Secure cookie cannot be imported from HTTP"
        );
        if (nv[0].startsWith("__Secure-")) Json.require(
          secure,
          "__Secure- cookie requires HTTPS/Secure"
        );
        if (nv[0].startsWith("__Host-")) Json.require(
          secure && path.equals("/"),
          "__Host- cookie requires HTTPS/Secure/Path=/"
        );
        parsed.add(new Cookie(origin(u), nv[0], nv[1], path, secure, httpOnly, expires, ++order));
      }
    Json.require(!parsed.isEmpty(), "No Set-Cookie fields in completed response");
    Map<String, Cookie> next = new LinkedHashMap<>(entries);
    for (Cookie c : parsed) {
      String key = c.origin + "\n" + c.name + "\n" + c.path;
      if (c.expires <= System.currentTimeMillis()) next.remove(key);
      else next.put(key, c);
    }
    Json.require(next.size() <= 100, "Session cookie limit100. Clear first.");
    entries.clear();
    entries.putAll(next);
    return summary();
  }

  synchronized String header(URI uri) {
    entries.values().removeIf(c -> c.expires <= System.currentTimeMillis());
    String path = uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
    return String.join(
      "; ",
      entries
        .values()
        .stream()
        .filter(
          c ->
            c.origin.equals(origin(uri)) &&
            (!c.secure || uri.getScheme().equals("https")) &&
            (path.equals(c.path) ||
              (path.startsWith(c.path) &&
                (c.path.endsWith("/") ||
                  (path.length() > c.path.length() && path.charAt(c.path.length()) == '/'))))
        )
        .sorted(
          Comparator.comparingInt((Cookie c) -> c.path.length())
            .reversed()
            .thenComparingLong(c -> c.order)
        )
        .map(c -> c.name + "=" + c.value)
        .toList()
    );
  }

  synchronized ObjectNode summary() {
    entries.values().removeIf(c -> c.expires <= System.currentTimeMillis());
    return Json.obj()
      .put("count", entries.size())
      .put(
        "note",
        "Values omitted. Origin+port bound host-only session jar. Explicit response import and request opt-in only. No disk/cloud persistence; Domain/Expires unsupported."
      );
  }

  synchronized void clear() {
    entries.clear();
  }
}
