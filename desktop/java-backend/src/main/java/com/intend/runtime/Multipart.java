package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

final class Multipart {

  static void text(ByteArrayOutputStream out, String s) throws IOException {
    out.write(s.getBytes(StandardCharsets.UTF_8));
    Json.require(out.size() <= 13 * 1024 * 1024, "Multipart exceeds13MB");
  }

  static String quoted(String s) {
    Json.require(
      !s.isEmpty() &&
        s.length() <= 255 &&
        !s.contains("\r") &&
        !s.contains("\n") &&
        !s.contains("\"") &&
        !s.contains("\\"),
      "Invalid multipart field/filename"
    );
    return s;
  }

  static byte[] encode(
    JsonNode r,
    String raw,
    Map<String, String> secrets,
    Map<String, String> vars,
    String boundary
  ) throws Exception {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    boolean fields = Json.text(r, "bodyMode").equals("multipart");
    int textBytes = 0;
    if (fields) for (JsonNode row : r.path("form"))
      if (row.path("enabled").asBoolean()) {
        String key = Json.text(row, "key"),
          name = quoted(Json.interpolate(key, vars)),
          value = Engine.pairValue(
            row,
            secrets,
            "request:" + Json.text(r, "id") + ":form:" + key,
            vars
          );
        textBytes += value.getBytes(StandardCharsets.UTF_8).length;
        Json.require(textBytes <= Json.LIMIT, "Multipart text exceeds2MB");
        text(
          out,
          "--" +
            boundary +
            "\r\nContent-Disposition: form-data; name=\"" +
            name +
            "\"\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" +
            value +
            "\r\n"
        );
      }
    JsonNode u = r.path("upload");
    if (u.isObject()) {
      byte[] file;
      try {
        file = Base64.getDecoder().decode(Json.text(u, "data"));
      } catch (Exception e) {
        throw new IllegalArgumentException("Invalid file encoding");
      }
      Json.require(file.length <= 10 * 1024 * 1024, "Upload exceeds10MB");
      String mime = Json.text(u, "mime");
      Json.require(
        mime.length() <= 150 && !mime.contains("\r") && !mime.contains("\n"),
        "Invalid file MIME type"
      );
      text(
        out,
        "--" +
          boundary +
          "\r\nContent-Disposition: form-data; name=\"" +
          quoted(u.has("fieldName") ? Json.text(u, "fieldName") : "file") +
          "\"; filename=\"" +
          quoted(Json.text(u, "name")) +
          "\"\r\nContent-Type: " +
          mime +
          "\r\n\r\n"
      );
      out.write(file);
      text(out, "\r\n");
    }
    if (!fields && !raw.isEmpty()) text(
      out,
      "--" + boundary + "\r\nContent-Disposition: form-data; name=\"data\"\r\n\r\n" + raw + "\r\n"
    );
    text(out, "--" + boundary + "--\r\n");
    return out.toByteArray();
  }
}
