package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.io.StringReader;
import java.util.*;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.xpath.*;
import org.w3c.dom.*;
import org.xml.sax.InputSource;

/** Read-only inspection. No network, scripts, external entities, or executable expressions. */
final class ResponseQuery {

  static ObjectNode inspect(String body, String kind, String expression) throws Exception {
    Json.require(
      body.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= Json.LIMIT,
      "Response exceeds query limit"
    );
    Json.require(
      expression.length() <= 512 && !expression.isBlank(),
      "Use a query from 1 to 512 characters"
    );
    if (kind.equals("jsonpath")) return json(body, expression);
    Json.require(kind.equals("xpath"), "Unknown filter type");
    XmlPathQuery.parse(expression);
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
    factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
    factory.setCoalescing(true);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    var builder = factory.newDocumentBuilder();
    builder.setErrorHandler(new org.xml.sax.helpers.DefaultHandler());
    Document doc = builder.parse(new InputSource(new StringReader(body)));
    doc.normalizeDocument();
    List<Node> nodes = XmlPathQuery.select(doc, expression);
    ArrayNode values = Json.arr();
    int total = 0;
    for (Node node : nodes) {
      String text = node.getTextContent();
      total += text.getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
      Json.require(total <= Json.LIMIT, "XPath aggregate text exceeds2MB");
      values.add(text);
    }
    return result(
      values,
      "XPath bounded child/descendant paths,indexes,attribute existence/equality and terminal child/descendant text()/comment() with optional per-parent index"
    );
  }

  record Selector(
    String key,
    Integer index,
    boolean wildcard,
    Integer[] slice,
    JsonPathFilter filter
  ) {}

  record Bracket(List<Selector> selectors, int end) {}

  static String quotedKey(String text) {
    char quote = text.charAt(0);
    StringBuilder decoded = new StringBuilder();
    int at = 1;
    boolean closed = false;
    while (at < text.length()) {
      char ch = text.charAt(at++);
      if (ch == quote) {
        closed = true;
        break;
      }
      if (ch == '\\') {
        Json.require(at < text.length(), "Unclosed JSONPath string escape");
        char escape = text.charAt(at++);
        switch (escape) {
          case '\'', '"', '\\', '/' -> decoded.append(escape);
          case 'n' -> decoded.append('\n');
          case 'r' -> decoded.append('\r');
          case 't' -> decoded.append('\t');
          case 'b' -> decoded.append('\b');
          case 'f' -> decoded.append('\f');
          case 'u' -> {
            Json.require(at + 4 <= text.length(), "Invalid JSONPath Unicode escape");
            String hex = text.substring(at, at + 4);
            Json.require(hex.matches("[0-9a-fA-F]{4}"), "Invalid JSONPath Unicode escape");
            decoded.append((char) Integer.parseInt(hex, 16));
            at += 4;
          }
          default -> throw new IllegalArgumentException("Unsupported JSONPath string escape");
        }
      } else {
        Json.require(ch >= 32, "Invalid JSONPath string control character");
        decoded.append(ch);
      }
      Json.require(decoded.length() <= 100, "JSONPath key exceeds100 characters");
    }
    Json.require(closed && at == text.length(), "Unclosed JSONPath quoted field or trailing text");
    return decoded.toString();
  }

  static Bracket bracket(String expression, int start, JsonNode root) throws Exception {
    int begin = start + 1;
    while (begin < expression.length() && Character.isWhitespace(expression.charAt(begin))) begin++;
    if (begin < expression.length() && expression.charAt(begin) == '?') {
      int end = JsonPathFilter.end(expression, begin);
      return new Bracket(
        List.of(
          new Selector(
            null,
            null,
            false,
            null,
            JsonPathFilter.parse(expression.substring(begin, end), root)
          )
        ),
        end + 1
      );
    }
    int at = start + 1,
      part = at;
    char quote = 0;
    boolean escape = false;
    List<String> tokens = new ArrayList<>();
    for (; at < expression.length(); at++) {
      char ch = expression.charAt(at);
      if (quote != 0) {
        if (escape) escape = false;
        else if (ch == '\\') escape = true;
        else if (ch == quote) quote = 0;
      } else if (ch == '\'' || ch == '"') quote = ch;
      else if (ch == ',' || ch == ']') {
        tokens.add(expression.substring(part, at).trim());
        part = at + 1;
        if (ch == ']') break;
      }
    }
    Json.require(at < expression.length() && quote == 0, "Unclosed JSONPath bracket");
    Json.require(tokens.size() <= 32, "JSONPath exceeds32 selectors per segment");
    List<Selector> selectors = new ArrayList<>();
    for (String token : tokens) {
      Json.require(!token.isEmpty(), "Empty JSONPath selector");
      if (token.charAt(0) == '\'' || token.charAt(0) == '"') selectors.add(
        new Selector(quotedKey(token), null, false, null, null)
      );
      else if (token.equals("*")) selectors.add(new Selector(null, null, true, null, null));
      else if (token.startsWith("?")) {
        Json.require(tokens.size() == 1, "Filters cannot be combined in selector unions");
        selectors.add(new Selector(null, null, false, null, JsonPathFilter.parse(token, root)));
      } else if (token.matches("-?[0-9]{1,6}") && !token.equals("-0")) selectors.add(
        new Selector(null, Integer.valueOf(token), false, null, null)
      );
      else if (token.matches("(?:-?[0-9]{1,6})?:(?:-?[0-9]{1,6})?(?::(?:-?[0-9]{1,6})?)?")) {
        String[] parts = token.split(":", -1);
        selectors.add(
          new Selector(
            null,
            null,
            false,
            new Integer[] {
              parts[0].isEmpty() ? null : Integer.valueOf(parts[0]),
              parts[1].isEmpty() ? null : Integer.valueOf(parts[1]),
              parts.length < 3 || parts[2].isEmpty() ? 1 : Integer.valueOf(parts[2]),
            },
            null
          )
        );
      } else throw new IllegalArgumentException(
        "Unsupported JSONPath selector; no scripts or functions"
      );
    }
    return new Bracket(selectors, at + 1);
  }

  static void add(List<JsonNode> next, JsonNode value) {
    Json.require(next.size() < 1000, "Query matches more than1,000 values");
    next.add(value);
  }

  static void select(JsonNode node, Selector s, List<JsonNode> next, int[] visits) {
    if (s.filter() != null && node.isContainerNode()) {
      for (JsonNode child : node) {
        Json.require(++visits[0] <= 100000, "Query exceeds100,000 candidate visits");
        if (s.filter().test(child)) add(next, child);
      }
    } else if (s.wildcard() && node.isContainerNode()) for (JsonNode child : node) add(next, child);
    else if (s.slice() != null && node.isArray()) {
      Integer[] slice = s.slice();
      int len = node.size(),
        step = slice[2];
      if (step != 0) {
        int start = slice[0] == null ? (step > 0 ? 0 : len - 1) : normalize(slice[0], len),
          stop = slice[1] == null ? (step > 0 ? len : -1) : normalize(slice[1], len);
        start = clamp(start, step > 0 ? 0 : -1, step > 0 ? len : len - 1);
        stop = clamp(stop, step > 0 ? 0 : -1, step > 0 ? len : len - 1);
        for (int n = start; step > 0 ? n < stop : n > stop; n += step) add(next, node.get(n));
      }
    } else if (s.index() != null && node.isArray()) {
      int n = normalize(s.index(), node.size());
      if (n >= 0 && n < node.size()) add(next, node.get(n));
    } else if (s.key() != null && node.isObject() && node.has(s.key())) add(
      next,
      node.get(s.key())
    );
  }

  record Visit(JsonNode node, int depth) {}

  static ObjectNode json(String body, String expression) throws Exception {
    Json.require(expression.startsWith("$"), "JSONPath must begin with $");
    JsonNode root = SchemaCheck.parse(body);
    List<JsonNode> nodes = new ArrayList<>();
    nodes.add(root);
    int at = 1,
      steps = 0;
    int[] visits = { 0 };
    while (at < expression.length()) {
      Json.require(++steps <= 32, "JSONPath exceeds32 segments");
      boolean descendant = false;
      List<Selector> selectors;
      if (expression.charAt(at) == '.') {
        at++;
        if (at < expression.length() && expression.charAt(at) == '.') {
          descendant = true;
          at++;
        }
        Json.require(at < expression.length(), "Missing JSONPath selector");
        if (expression.charAt(at) == '[') {
          Json.require(descendant, "Bracket after single dot not supported");
          Bracket b = bracket(expression, at, root);
          selectors = b.selectors();
          at = b.end();
        } else {
          int start = at;
          while (at < expression.length() && ".[]".indexOf(expression.charAt(at)) < 0) at++;
          String key = expression.substring(start, at);
          Json.require(
            key.equals("*") || key.matches("[A-Za-z_][A-Za-z0-9_-]*"),
            "Invalid JSONPath field; no scripts or functions"
          );
          selectors = List.of(
            new Selector(key.equals("*") ? null : key, null, key.equals("*"), null, null)
          );
        }
      } else if (expression.charAt(at) == '[') {
        Bracket b = bracket(expression, at, root);
        selectors = b.selectors();
        at = b.end();
      } else throw new IllegalArgumentException("Invalid JSONPath segment");
      List<JsonNode> next = new ArrayList<>();
      for (JsonNode node : nodes) {
        if (!descendant) {
          for (Selector selector : selectors) {
            Json.require(++visits[0] <= 100000, "Query exceeds100,000 candidate visits");
            select(node, selector, next, visits);
          }
        } else {
          Deque<Visit> pending = new ArrayDeque<>();
          pending.push(new Visit(node, 0));
          while (!pending.isEmpty()) {
            Visit visit = pending.pop();
            Json.require(
              ++visits[0] <= 100000 && visit.depth() <= 128,
              "Descendant query exceeds100,000 visits or128 depth"
            );
            for (Selector selector : selectors) {
              Json.require(++visits[0] <= 100000, "Query exceeds100,000 candidate visits");
              select(visit.node(), selector, next, visits);
            }
            if (visit.node().isContainerNode()) {
              List<JsonNode> children = new ArrayList<>();
              visit.node().elements().forEachRemaining(children::add);
              Json.require(
                children.size() + pending.size() <= 100000,
                "Descendant traversal exceeds100,000 pending nodes"
              );
              for (int i = children.size() - 1; i >= 0; i--) pending.push(
                new Visit(children.get(i), visit.depth() + 1)
              );
            }
          }
        }
      }
      nodes = next;
    }
    ArrayNode values = Json.arr();
    nodes.forEach(values::add);
    return result(
      values,
      "JSONPath bounded paths, unions, descendants and filters (not full RFC9535)"
    );
  }

  static int normalize(int index, int len) {
    return index < 0 ? len + index : index;
  }

  static int clamp(int n, int low, int high) {
    return Math.min(Math.max(n, low), high);
  }

  static ObjectNode result(ArrayNode values, String language) throws Exception {
    String output = Json.M.writerWithDefaultPrettyPrinter().writeValueAsString(values);
    Json.require(
      output.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= Json.LIMIT,
      "Query output exceeds 2 MB"
    );
    return Json.obj().put("count", values.size()).put("output", output).put("language", language);
  }
}
