package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import java.util.*;

/** Bounded RFC9535-shaped bounded logical existence/primitive comparisons. Never evaluates scripts/functions/regex. */
final class JsonPathFilter {

  final List<Object> keys;
  List<Object> rightKeys;
  JsonNode root;
  boolean rightRoot, leftRoot;
  JsonNode leftLiteral;
  final int[] comparisonWork = { 0 };
  final String op;
  JsonNode expected;
  final java.util.function.Predicate<JsonNode> expression;

  JsonPathFilter(List<Object> keys, String op, JsonNode expected) {
    this.keys = keys;
    this.op = op;
    this.expected = expected;
    this.expression = null;
  }

  JsonPathFilter(java.util.function.Predicate<JsonNode> expression) {
    this.keys = List.of();
    this.op = "expression";
    this.expected = null;
    this.expression = expression;
  }

  static JsonPathFilter parse(String raw) throws Exception {
    return parse(raw, null);
  }

  static JsonPathFilter parse(String raw, JsonNode root) throws Exception {
    Json.require(raw.length() <= 512, "Filter exceeds512 characters");
    String s = raw.trim();
    Json.require(s.startsWith("?"), "Invalid JSONPath filter");
    Parser parser = new Parser(s.substring(1), root);
    JsonPathFilter result = parser.or(0);
    parser.space();
    Json.require(
      parser.at == parser.source.length(),
      "Unexpected filter expression; no functions, scripts or nested selectors"
    );
    return result;
  }

  static final class Parser {

    final String source;
    final JsonNode root;
    int at = 0,
      nodes = 0;

    Parser(String source, JsonNode root) {
      this.source = source;
      this.root = root;
    }

    void space() {
      while (at < source.length() && Character.isWhitespace(source.charAt(at))) at++;
    }

    boolean take(String value) {
      space();
      if (source.startsWith(value, at)) {
        at += value.length();
        return true;
      }
      return false;
    }

    void node(int depth) {
      Json.require(
        depth <= 8 && ++nodes <= 32,
        "Filter exceeds8 nesting levels or32 expression nodes"
      );
    }

    JsonPathFilter or(int depth) throws Exception {
      JsonPathFilter left = and(depth);
      while (take("||")) {
        node(depth);
        JsonPathFilter a = left,
          b = and(depth);
        left = new JsonPathFilter(n -> a.test(n) || b.test(n));
      }
      return left;
    }

    JsonPathFilter and(int depth) throws Exception {
      JsonPathFilter left = unary(depth);
      while (take("&&")) {
        node(depth);
        JsonPathFilter a = left,
          b = unary(depth);
        left = new JsonPathFilter(n -> a.test(n) && b.test(n));
      }
      return left;
    }

    JsonPathFilter unary(int depth) throws Exception {
      node(depth);
      space();
      if (take("!")) {
        JsonPathFilter child = unary(depth + 1);
        return new JsonPathFilter(n -> !child.test(n));
      }
      if (take("(")) {
        JsonPathFilter child = or(depth + 1);
        Json.require(take(")"), "Unclosed filter parentheses");
        return child;
      }
      int start = at;
      char quote = 0;
      boolean escape = false;
      int brackets = 0;
      while (at < source.length()) {
        char c = source.charAt(at);
        if (quote != 0) {
          if (escape) escape = false;
          else if (c == '\\') escape = true;
          else if (c == quote) quote = 0;
        } else if (c == '"' || c == '\'') quote = c;
        else if (c == '[') brackets++;
        else if (c == ']') brackets--;
        else if (
          brackets == 0 && (c == ')' || source.startsWith("&&", at) || source.startsWith("||", at))
        ) break;
        at++;
      }
      Json.require(quote == 0 && brackets == 0 && at > start, "Missing or unclosed filter operand");
      return atomic("?" + source.substring(start, at), root);
    }
  }

  static JsonPathFilter atomic(String raw, JsonNode root) throws Exception {
    String s = raw.trim();
    Json.require(s.startsWith("?"), "Invalid JSONPath filter");
    s = s.substring(1).trim();
    if (s.startsWith("(")) {
      Json.require(s.endsWith(")"), "Unclosed JSONPath filter");
      s = s.substring(1, s.length() - 1).trim();
    }
    int split = -1;
    String op = null;
    char quote = 0;
    boolean escape = false;
    int brackets = 0;
    for (int i = 0; i < s.length(); i++) {
      char ch = s.charAt(i);
      if (quote != 0) {
        if (escape) escape = false;
        else if (ch == '\\') escape = true;
        else if (ch == quote) quote = 0;
        continue;
      }
      if (ch == '\'' || ch == '"') {
        quote = ch;
        continue;
      }
      if (ch == '[') {
        brackets++;
        continue;
      }
      if (ch == ']') {
        brackets--;
        continue;
      }
      if (brackets == 0) {
        for (String candidate : List.of("==", "!=", "<=", ">=", "<", ">"))
          if (s.startsWith(candidate, i)) {
            split = i;
            op = candidate;
            break;
          }
        if (split >= 0) break;
      }
    }
    String left = split < 0 ? s : s.substring(0, split).trim(),
      right = split < 0 ? null : s.substring(split + op.length()).trim();
    Json.require(
      !left.isEmpty() && (right == null || !right.isEmpty()),
      "Comparison operand missing"
    );
    boolean leftPath = left.startsWith("@") || left.startsWith("$");
    JsonPathFilter result;
    if (leftPath) {
      Json.require(!left.startsWith("$") || root != null, "Root response context required");
      Singular path = singular(left);
      Json.require(path.end() == left.length(), "Left operand must be singular path");
      result = new JsonPathFilter(path.keys(), op == null ? "exists" : op, null);
      result.leftRoot = left.startsWith("$");
    } else {
      Json.require(op != null, "Bare literal is not existence query");
      result = new JsonPathFilter(List.of(), op, null);
      result.leftLiteral = literal(left);
    }
    result.root = root;
    if (right == null) return result;
    if (right.startsWith("@") || right.startsWith("$")) {
      Json.require(!right.startsWith("$") || root != null, "Root response context required");
      Singular path = singular(right);
      Json.require(path.end() == right.length(), "Right operand must be singular path");
      result.rightKeys = path.keys();
      result.rightRoot = right.startsWith("$");
      return result;
    }
    return result.withExpected(literal(right));
  }

  JsonPathFilter withExpected(JsonNode value) {
    expected = value;
    return this;
  }

  static JsonNode literal(String text) throws Exception {
    JsonNode value = text.startsWith("'")
      ? Json.M.getNodeFactory().textNode(ResponseQuery.quotedKey(text))
      : SchemaCheck.parse(text);
    Json.require(
      value != null && value.isValueNode(),
      "Comparison literal must string,number,boolean or null"
    );
    return value;
  }

  record Singular(List<Object> keys, int end) {}

  static Singular singular(String s) throws Exception {
    Json.require(s.startsWith("@") || s.startsWith("$"), "Singular path required");
    int at = 1;
    List<Object> keys = new ArrayList<>();
    while (at < s.length() && (s.charAt(at) == '.' || s.charAt(at) == '[')) {
      Json.require(keys.size() < 8, "Filter path bound8segments");
      if (s.charAt(at) == '.') {
        int start = ++at;
        while (
            at < s.length() &&
            (Character.isLetterOrDigit(s.charAt(at)) || s.charAt(at) == '_' || s.charAt(at) == '-')
          )
          at++;
        String key = s.substring(start, at);
        Json.require(
          key.matches("[A-Za-z_][A-Za-z0-9_-]*") && key.length() <= 100,
          "Invalid filter field"
        );
        keys.add(key);
      } else {
        int start = at++;
        char quote = 0;
        boolean escape = false;
        for (; at < s.length(); at++) {
          char ch = s.charAt(at);
          if (quote != 0) {
            if (escape) escape = false;
            else if (ch == '\\') escape = true;
            else if (ch == quote) quote = 0;
          } else if (ch == '\'' || ch == '"') quote = ch;
          else if (ch == ']') break;
        }
        Json.require(at < s.length() && quote == 0, "Unclosed filter singular selector");
        String token = s.substring(start + 1, at++).trim();
        if (token.startsWith("\'") || token.startsWith("\"")) keys.add(
          ResponseQuery.quotedKey(token)
        );
        else {
          Json.require(
            token.matches("0|-?[1-9][0-9]{0,5}"),
            "Filter requires one name/index,not wildcard/union/slice/filter"
          );
          keys.add(Integer.parseInt(token));
        }
      }
    }
    return new Singular(keys, at);
  }

  static JsonNode resolve(JsonNode actual, List<Object> keys) {
    for (Object key : keys) {
      if (key instanceof String name) {
        if (!actual.isObject() || !actual.has(name)) return null;
        actual = actual.get(name);
      } else {
        int index = (Integer) key;
        if (!actual.isArray()) return null;
        if (index < 0) index += actual.size();
        if (index < 0 || index >= actual.size()) return null;
        actual = actual.get(index);
      }
    }
    return actual;
  }

  static boolean equal(JsonNode a, JsonNode b, int depth, int[] work) {
    Json.require(
      depth <= 32 && ++work[0] <= 10000,
      "Filter comparison exceeds32depth/10000cumulative nodes per comparison operand"
    );
    if (a == null || b == null) return a == b;
    if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue()) == 0;
    if (a.isArray() && b.isArray()) {
      if (a.size() != b.size()) return false;
      for (int i = 0; i < a.size(); i++) if (
        !equal(a.get(i), b.get(i), depth + 1, work)
      ) return false;
      return true;
    }
    if (a.isObject() && b.isObject()) {
      if (a.size() != b.size()) return false;
      var fields = a.fields();
      while (fields.hasNext()) {
        var entry = fields.next();
        if (
          !b.has(entry.getKey()) || !equal(entry.getValue(), b.get(entry.getKey()), depth + 1, work)
        ) return false;
      }
      return true;
    }
    return a.equals(b);
  }

  boolean test(JsonNode node) {
    if (expression != null) return expression.test(node);
    JsonNode actual = leftLiteral != null ? leftLiteral : resolve(leftRoot ? root : node, keys);
    if (op.equals("exists")) return actual != null;
    JsonNode expected =
      rightKeys == null ? this.expected : resolve(rightRoot ? root : node, rightKeys);
    boolean equal = equal(actual, expected, 0, comparisonWork);
    if (op.equals("==")) return equal;
    if (op.equals("!=")) return !equal;
    Integer order = null;
    if (actual != null && expected != null) {
      if (actual.isNumber() && expected.isNumber()) order = actual
        .decimalValue()
        .compareTo(expected.decimalValue());
      else if (actual.isTextual() && expected.isTextual()) order = compareUnicode(
        actual.asText(),
        expected.asText()
      );
    }
    return switch (op) {
      case "<" -> order != null && order < 0;
      case ">" -> order != null && order > 0;
      case "<=" -> equal || (order != null && order < 0);
      case ">=" -> equal || (order != null && order > 0);
      default -> false;
    };
  }

  static int compareUnicode(String a, String b) {
    int i = 0,
      j = 0;
    while (i < a.length() && j < b.length()) {
      int x = a.codePointAt(i),
        y = b.codePointAt(j);
      if (x != y) return Integer.compare(x, y);
      i += Character.charCount(x);
      j += Character.charCount(y);
    }
    return Integer.compare(a.length() - i, b.length() - j);
  }

  static int end(String expression, int at) {
    char quote = 0;
    boolean escape = false;
    int brackets = 0;
    for (int i = at; i < expression.length(); i++) {
      char c = expression.charAt(i);
      if (quote != 0) {
        if (escape) escape = false;
        else if (c == '\\') escape = true;
        else if (c == quote) quote = 0;
      } else if (c == '"' || c == '\'') quote = c;
      else if (c == '[') brackets++;
      else if (c == ']') {
        if (brackets == 0) return i;
        brackets--;
      }
    }
    throw new IllegalArgumentException("Unclosed JSONPath filter bracket");
  }
}
