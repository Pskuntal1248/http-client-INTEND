package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.math.*;
import java.util.*;

/** Offline, bounded JSON schema subset. Unknown keywords cannot produce a conformance pass. */
final class SchemaCheck {

  static final Set<String> KNOWN = Set.of(
    "$schema",
    "$id",
    "$ref",
    "$defs",
    "definitions",
    "title",
    "description",
    "default",
    "examples",
    "type",
    "properties",
    "required",
    "additionalProperties",
    "items",
    "additionalItems",
    "prefixItems",
    "minItems",
    "maxItems",
    "minLength",
    "maxLength",
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "multipleOf",
    "enum",
    "const",
    "allOf",
    "anyOf",
    "oneOf",
    "not",
    "minProperties",
    "maxProperties",
    "nullable",
    "readOnly",
    "writeOnly",
    "deprecated",
    "uniqueItems",
    "contains",
    "minContains",
    "maxContains",
    "dependentRequired",
    "dependentSchemas",
    "if",
    "then",
    "else",
    "propertyNames",
    "dependencies",
    "pattern",
    "patternProperties"
  );
  static final ObjectMapper EXACT = new ObjectMapper()
    .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
    .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
    .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
    .enable(DeserializationFeature.USE_BIG_INTEGER_FOR_INTS);

  static JsonNode parse(String text) throws Exception {
    return EXACT.readTree(text);
  }

  final JsonNode root;
  final boolean legacyTuple;
  final ArrayNode issues = Json.arr(),
    unsupported = Json.arr();
  int work;
  long regexWork;
  boolean regexUsed;
  Map<String, com.google.re2j.Pattern> regexCache = new HashMap<>();

  SchemaCheck(JsonNode root) {
    this.root = root;
    String dialect = root.path("$schema").asText();
    legacyTuple =
      dialect.equals("http://json-schema.org/draft-07/schema#") ||
      dialect.equals("https://json-schema.org/draft-07/schema#");
  }

  static ObjectNode check(JsonNode schema, JsonNode data) {
    return check(schema, data, schema);
  }

  static ObjectNode check(JsonNode schema, JsonNode data, JsonNode root) {
    SchemaCheck c = new SchemaCheck(root);
    try {
      c.walk(schema, data, "$", 0, new HashSet<>());
    } catch (Exception e) {
      c.unknown("$", "Bound or unsupported schema structure");
    }
    ObjectNode out = Json.obj().put(
      "state",
      !c.issues.isEmpty() ? "violated" : !c.unsupported.isEmpty() ? "incomplete" : "passed"
    );
    if (c.regexUsed) out.put(
      "patternNote",
      "Pattern subset: RE2/J ASCII printable pattern/input only,unanchored search unless ^/$ supplied. No flags,lookaround,backrefs,Unicode/class escapes or full ECMA262 parity. Pattern1024chars/program4096,64cached,1M cumulative input chars. Unsupported/bounds incomplete. Values/patterns omitted,paths retained."
    );
    out.set("issues", c.issues);
    out.set("unsupported", c.unsupported);
    return out;
  }

  void issue(String path, String code) {
    if (issues.size() < 100) issues.add(Json.obj().put("path", path).put("code", code));
  }

  void unknown(String path, String code) {
    if (unsupported.size() < 100) unsupported.add(Json.obj().put("path", path).put("code", code));
  }

  void walk(JsonNode s, JsonNode d, String path, int depth, Set<String> refs) {
    if (++work > 10000 || depth > 32) throw new IllegalArgumentException();
    if (s.isBoolean()) {
      if (!s.asBoolean()) issue(path, "false schema");
      return;
    }
    if (!s.isObject()) {
      unknown(path, "schema must be object or boolean");
      return;
    }
    if (s.has("$schema")) {
      String dialect = s.path("$schema").asText();
      if (
        !Set.of(
          "http://json-schema.org/draft-07/schema#",
          "https://json-schema.org/draft-07/schema#",
          "https://json-schema.org/draft/2020-12/schema"
        ).contains(dialect)
      ) {
        unknown(path, "unsupported schema dialect");
        return;
      }
      if (s != root && !dialect.equals(root.path("$schema").asText())) {
        unknown(path, "nested dialect change unsupported");
        return;
      }
    }
    if (s != root && s.has("$id")) {
      unknown(path, "nested schema resource/base URI unsupported");
      return;
    }
    if (s.has("$ref")) {
      String ref;
      try {
        if (!s.path("$ref").isTextual()) throw new IllegalArgumentException();
        ref = localFragment(s.path("$ref").asText());
      } catch (Exception bad) {
        unknown(path, "invalid or unsupported local reference fragment");
        return;
      }
      String visit = ref + "\u0000" + path;
      if ((!ref.equals("#") && !ref.startsWith("#/")) || refs.contains(visit)) {
        unknown(path, "unresolved or cyclic reference");
        return;
      }
      JsonNode target = root;
      try {
        for (String raw : ref.equals("#") ? new String[0] : ref.substring(2).split("/", -1)) {
          if (raw.matches(".*~(?![01]).*")) throw new IllegalArgumentException();
          String k = raw.replace("~1", "/").replace("~0", "~");
          if (
            target != root && target.isObject() && (target.has("$id") || target.has("$schema"))
          ) throw new IllegalArgumentException();
          if (target.isObject()) {
            if (!target.has(k)) throw new IllegalArgumentException();
            target = target.get(k);
          } else if (target.isArray()) {
            if (!k.matches("0|[1-9][0-9]*") || k.length() > 9) throw new IllegalArgumentException();
            int index = Integer.parseInt(k);
            if (index >= target.size()) throw new IllegalArgumentException();
            target = target.get(index);
          } else throw new IllegalArgumentException();
        }
        Set<String> next = new HashSet<>(refs);
        next.add(visit);
        walk(target, d, path, depth + 1, next);
      } catch (Exception e) {
        unknown(path, "invalid local reference");
      }
      if (legacyTuple) return;
    }
    if (legacyTuple) for (String k : List.of(
      "prefixItems",
      "dependentRequired",
      "dependentSchemas",
      "minContains",
      "maxContains"
    ))
      if (s.has(k)) unknown(path, "keyword outside supported draft07 subset: " + k);
    s.fieldNames().forEachRemaining(k -> {
      if (!KNOWN.contains(k)) unknown(path, "unsupported keyword: " + k);
    });
    for (String k : List.of(
      "minItems",
      "maxItems",
      "minLength",
      "maxLength",
      "minProperties",
      "maxProperties",
      "minContains",
      "maxContains"
    ))
      if (s.has(k)) {
        JsonNode n = s.get(k);
        if (!n.isIntegralNumber() || !n.canConvertToInt() || n.asInt() < 0) unknown(
          path,
          "invalid nonnegative integer keyword: " + k
        );
      }
    for (String k : List.of(
      "minimum",
      "maximum",
      "exclusiveMinimum",
      "exclusiveMaximum",
      "multipleOf"
    ))
      if (s.has(k)) {
        JsonNode n = s.get(k);
        if (!n.isNumber() || (k.equals("multipleOf") && n.decimalValue().signum() <= 0)) unknown(
          path,
          "invalid numeric keyword: " + k
        );
      }
    for (String k : List.of(
      "properties",
      "patternProperties",
      "$defs",
      "definitions",
      "dependentRequired",
      "dependentSchemas"
    ))
      if (s.has(k) && !s.get(k).isObject()) unknown(path, "invalid object keyword: " + k);
    if (s.has("required")) {
      JsonNode required = s.get("required");
      Set<String> names = new HashSet<>();
      if (!required.isArray()) unknown(path, "invalid required");
      else for (JsonNode name : required) {
        if (++work > 10000) throw new IllegalArgumentException();
        if (!name.isTextual() || !names.add(name.asText())) unknown(
          path,
          "invalid or duplicate required name"
        );
      }
    }
    for (String key : List.of("dependentRequired", "dependentSchemas", "dependencies"))
      if (s.has(key) && (!key.equals("dependencies") || legacyTuple)) {
        JsonNode deps = s.get(key);
        if (!deps.isObject() || deps.size() > 200) unknown(
          path,
          "invalid dependency declaration: " + key
        );
        else {
          var declarations = deps.fields();
          while (declarations.hasNext()) {
            if (++work > 10000) throw new IllegalArgumentException();
            JsonNode value = declarations.next().getValue();
            boolean list =
              key.equals("dependentRequired") || (key.equals("dependencies") && value.isArray());
            if (list) {
              if (
                !value.isArray() ||
                value.size() > 200 ||
                (key.equals("dependencies") && value.isEmpty())
              ) {
                unknown(path, "invalid dependency list: " + key);
                continue;
              }
              Set<String> names = new HashSet<>();
              for (JsonNode name : value) {
                if (++work > 10000) throw new IllegalArgumentException();
                if (!name.isTextual() || !names.add(name.asText())) unknown(
                  path,
                  "invalid or duplicate dependency name: " + key
                );
              }
            } else if (!value.isObject() && !value.isBoolean()) unknown(
              path,
              "invalid dependency schema: " + key
            );
          }
        }
      }
    if (s.has("uniqueItems") && !s.path("uniqueItems").isBoolean()) unknown(
      path,
      "uniqueItems must be boolean"
    );
    if (s.has("enum") && !s.path("enum").isArray()) unknown(path, "enum must be array");
    for (String k : List.of(
      "additionalProperties",
      "contains",
      "propertyNames",
      "not",
      "if",
      "then",
      "else"
    ))
      if (s.has(k) && !s.get(k).isObject() && !s.get(k).isBoolean()) unknown(
        path,
        "invalid schema-valued keyword: " + k
      );
    if (s.has("nullable") && !s.path("nullable").isBoolean()) unknown(
      path,
      "nullable must be boolean"
    );
    boolean nullAllowed =
      s.path("nullable").isBoolean() &&
      s.path("nullable").asBoolean() &&
      d.isNull() &&
      s.path("type").isTextual() &&
      Set.of("object", "array", "string", "number", "integer", "boolean").contains(
        s.path("type").asText()
      );
    if (s.has("type")) {
      JsonNode types = s.get("type");
      List<String> wanted = new ArrayList<>();
      if (types.isTextual()) wanted.add(types.asText());
      else if (types.isArray()) for (JsonNode t : types) {
        if (!t.isTextual()) {
          unknown(path, "invalid type");
          return;
        }
        wanted.add(t.asText());
      }
      else {
        unknown(path, "invalid type");
        return;
      }
      if (
        wanted.isEmpty() ||
        wanted
          .stream()
          .anyMatch(
            t ->
              !Set.of("object", "array", "string", "number", "integer", "boolean", "null").contains(
                t
              )
          )
      ) {
        unknown(path, "unsupported type");
        return;
      }
      if (!nullAllowed && wanted.stream().noneMatch(t -> matches(t, d))) {
        issue(path, "type");
        return;
      }
    }
    if (s.has("enum")) {
      if (!s.get("enum").isArray()) unknown(path, "invalid enum");
      else {
        boolean found = false;
        for (JsonNode v : s.get("enum")) if (equal(v, d)) found = true;
        if (!found) issue(path, "enum");
      }
    }
    if (s.has("const") && !equal(s.get("const"), d)) issue(path, "const");
    if (d.isNumber()) {
      BigDecimal n = d.decimalValue();
      for (String k : List.of(
        "minimum",
        "maximum",
        "exclusiveMinimum",
        "exclusiveMaximum",
        "multipleOf"
      ))
        if (s.has(k)) {
          JsonNode limit = s.get(k);
          if (!limit.isNumber()) {
            unknown(path, "unsupported numeric boundary");
            continue;
          }
          BigDecimal v = limit.decimalValue();
          boolean bad = switch (k) {
            case "minimum" -> n.compareTo(v) < 0;
            case "maximum" -> n.compareTo(v) > 0;
            case "exclusiveMinimum" -> n.compareTo(v) <= 0;
            case "exclusiveMaximum" -> n.compareTo(v) >= 0;
            default -> v.signum() <= 0 || n.remainder(v).signum() != 0;
          };
          if (bad) issue(path, k);
        }
    }
    if (s.has("pattern")) {
      if (!s.path("pattern").isTextual()) unknown(path, "invalid pattern string");
      else {
        var compiled = regex(s.path("pattern").asText(), path);
        if (d.isTextual() && compiled != null) {
          Boolean match = search(compiled, d.asText(), path);
          if (Boolean.FALSE.equals(match)) issue(path, "pattern");
        }
      }
    }
    if (d.isTextual()) {
      int length = d.asText().codePointCount(0, d.asText().length());
      counts(s, path, "minLength", "maxLength", length);
    }
    if (d.isObject()) {
      counts(s, path, "minProperties", "maxProperties", d.size());
      JsonNode props = s.path("properties");
      if (s.has("properties") && !props.isObject()) unknown(path, "invalid properties");
      if (s.has("required")) {
        if (!s.get("required").isArray()) unknown(path, "invalid required");
        else for (JsonNode name : s.get("required")) {
          if (!name.isTextual()) unknown(path, "invalid required name");
          else if (!d.has(name.asText())) issue(path + "/" + escape(name.asText()), "required");
        }
      }
      Map<com.google.re2j.Pattern, JsonNode> patterns = new LinkedHashMap<>();
      boolean unresolved = false;
      if (s.has("patternProperties")) {
        JsonNode pp = s.path("patternProperties");
        if (!pp.isObject() || pp.size() > 64) {
          unknown(path, "invalid patternProperties or bound64");
          unresolved = true;
        } else {
          var entries = pp.fields();
          while (entries.hasNext()) {
            var e = entries.next();
            var re = regex(e.getKey(), path);
            if (re == null) unresolved = true;
            else patterns.put(re, e.getValue());
          }
        }
      }
      var fields = d.fields();
      while (fields.hasNext()) {
        var f = fields.next();
        String p = path + "/" + escape(f.getKey());
        boolean covered = false,
          uncertain = unresolved;
        if (props.isObject() && props.has(f.getKey())) {
          walk(props.get(f.getKey()), f.getValue(), p, depth + 1, refs);
          covered = true;
        }
        for (var e : patterns.entrySet()) {
          Boolean match = search(e.getKey(), f.getKey(), p);
          if (match == null) uncertain = true;
          else if (match) {
            walk(e.getValue(), f.getValue(), p, depth + 1, refs);
            covered = true;
          }
        }
        if (!covered && !uncertain && s.has("additionalProperties")) walk(
          s.get("additionalProperties"),
          f.getValue(),
          p,
          depth + 1,
          refs
        );
      }
    }

    if (d.isObject() && s.has("propertyNames")) {
      var names = d.fieldNames();
      while (names.hasNext()) {
        String name = names.next();
        walk(
          s.get("propertyNames"),
          Json.M.getNodeFactory().textNode(name),
          path + "/" + escape(name),
          depth + 1,
          new HashSet<>(refs)
        );
      }
    }
    if (s.has("dependencies")) {
      if (!legacyTuple) unknown(path, "dependencies requires explicit root draft07");
      else {
        JsonNode deps = s.get("dependencies");
        if (!deps.isObject() || deps.size() > 200) unknown(path, "invalid dependencies");
        else if (d.isObject()) {
          var entries = deps.fields();
          while (entries.hasNext()) {
            var entry = entries.next();
            if (++work > 10000) throw new IllegalArgumentException();
            JsonNode needed = entry.getValue();
            if (needed.isArray()) {
              if (needed.isEmpty() || needed.size() > 200) {
                unknown(path, "invalid dependency list");
                continue;
              }
              Set<String> names = new HashSet<>();
              for (JsonNode name : needed) {
                if (++work > 10000) throw new IllegalArgumentException();
                if (!name.isTextual() || !names.add(name.asText())) unknown(
                  path,
                  "invalid dependency name"
                );
                else if (d.has(entry.getKey()) && !d.has(name.asText())) issue(
                  path + "/" + escape(name.asText()),
                  "dependencies"
                );
              }
            } else if (!needed.isObject() && !needed.isBoolean()) unknown(
              path,
              "invalid dependency schema"
            );
            else if (d.has(entry.getKey())) walk(needed, d, path, depth + 1, new HashSet<>(refs));
          }
        }
      }
    }
    if (d.isObject() && s.has("dependentRequired")) {
      JsonNode deps = s.get("dependentRequired");
      if (!deps.isObject() || deps.size() > 200) unknown(path, "invalid dependentRequired");
      else {
        var names = deps.fields();
        while (names.hasNext()) {
          var entry = names.next();
          JsonNode needed = entry.getValue();
          if (!needed.isArray() || needed.size() > 200) {
            unknown(path, "invalid dependentRequired list");
            continue;
          }
          for (JsonNode name : needed) {
            if (++work > 10000) throw new IllegalArgumentException();
            if (!name.isTextual()) unknown(path, "invalid dependentRequired name");
            else if (d.has(entry.getKey()) && !d.has(name.asText())) issue(
              path + "/" + escape(name.asText()),
              "dependentRequired"
            );
          }
        }
      }
    }
    if (d.isArray() && s.has("uniqueItems")) {
      if (!s.path("uniqueItems").isBoolean()) unknown(path, "invalid uniqueItems");
      else if (s.path("uniqueItems").asBoolean()) {
        if (d.size() > 1000) unknown(path, "uniqueItems array bound1000");
        else for (int i = 0; i < d.size(); i++) for (int j = 0; j < i; j++) {
          if (++work > 10000) throw new IllegalArgumentException();
          if (equal(d.get(i), d.get(j))) {
            issue(path + "/" + i, "uniqueItems");
            break;
          }
        }
      }
    }
    if (d.isArray() && s.has("contains")) {
      int matches = 0,
        uncertain = 0;
      for (int i = 0; i < d.size(); i++) {
        SchemaCheck child = new SchemaCheck(root);
        child.regexCache = regexCache;
        child.work = work;
        child.regexWork = regexWork;
        child.walk(s.get("contains"), d.get(i), path + "/" + i, depth + 1, new HashSet<>(refs));
        work = child.work;
        regexWork = child.regexWork;
        regexUsed |= child.regexUsed;
        if (child.issues.isEmpty()) {
          if (child.unsupported.isEmpty()) matches++;
          else uncertain++;
        }
      }
      int min = 1,
        max = Integer.MAX_VALUE;
      boolean valid = true;
      for (String k : List.of("minContains", "maxContains"))
        if (s.has(k)) {
          JsonNode n = s.get(k);
          if (!n.isIntegralNumber() || !n.canConvertToInt() || n.asInt() < 0) {
            unknown(path, "invalid contains count");
            valid = false;
          } else if (k.equals("minContains")) min = n.asInt();
          else max = n.asInt();
        }
      if (valid) {
        if (matches > max || matches + uncertain < min) issue(path, "contains count");
        else if (matches < min || matches + uncertain > max) unknown(
          path,
          "incomplete contains count"
        );
      }
    }
    if (d.isArray()) {
      counts(s, path, "minItems", "maxItems", d.size());
      JsonNode prefix = s.path("prefixItems"),
        items = s.path("items");
      if (legacyTuple && s.has("prefixItems")) unknown(
        path,
        "prefixItems not supported in draft07"
      );
      if (!legacyTuple && s.has("additionalItems")) unknown(
        path,
        "additionalItems requires explicit root draft07"
      );
      if (!legacyTuple && items.isArray()) unknown(
        path,
        "tuple items requires explicit root draft07"
      );
      if (s.has("prefixItems") && !prefix.isArray()) unknown(path, "invalid prefixItems");
      for (int i = 0; i < d.size(); i++) {
        if (legacyTuple && items.isArray()) {
          if (i < items.size()) walk(items.get(i), d.get(i), path + "/" + i, depth + 1, refs);
          else if (s.has("additionalItems")) walk(
            s.get("additionalItems"),
            d.get(i),
            path + "/" + i,
            depth + 1,
            refs
          );
        } else if (!legacyTuple && prefix.isArray() && i < prefix.size()) walk(
          prefix.get(i),
          d.get(i),
          path + "/" + i,
          depth + 1,
          refs
        );
        else if (s.has("items") && !items.isArray()) walk(
          items,
          d.get(i),
          path + "/" + i,
          depth + 1,
          refs
        );
      }
    }
    for (String key : List.of("allOf", "anyOf", "oneOf"))
      if (s.has(key)) {
        JsonNode list = s.get(key);
        if (!list.isArray() || list.isEmpty() || list.size() > 32) {
          unknown(path, "invalid composition");
          continue;
        }
        int pass = 0,
          unknown = 0;
        for (JsonNode child : list) {
          SchemaCheck c = new SchemaCheck(root);
          c.regexCache = regexCache;
          c.work = work;
          c.regexWork = regexWork;
          c.walk(child, d, path, depth + 1, new HashSet<>(refs));
          work = c.work;
          regexWork = c.regexWork;
          regexUsed |= c.regexUsed;
          if (c.issues.isEmpty()) {
            if (c.unsupported.isEmpty()) pass++;
            else unknown++;
          } else if (key.equals("allOf")) for (JsonNode i : c.issues)
            if (issues.size() < 100) issues.add(i);
        }
        if (key.equals("allOf")) {
          if (unknown > 0) unknown(path, "incomplete allOf");
        } else if (key.equals("anyOf")) {
          if (pass == 0) {
            if (unknown > 0) unknown(path, "incomplete anyOf");
            else issue(path, "anyOf");
          }
        } else if (pass > 1 || (pass == 0 && unknown == 0)) issue(path, "oneOf");
        else if (unknown > 0) unknown(path, "incomplete oneOf");
      }
    if (d.isObject() && s.has("dependentSchemas")) {
      JsonNode deps = s.get("dependentSchemas");
      if (!deps.isObject() || deps.size() > 200) unknown(path, "invalid dependentSchemas");
      else {
        var entries = deps.fields();
        while (entries.hasNext()) {
          var entry = entries.next();
          if (++work > 10000) throw new IllegalArgumentException();
          if (d.has(entry.getKey())) walk(
            entry.getValue(),
            d,
            path,
            depth + 1,
            new HashSet<>(refs)
          );
        }
      }
    }
    if (s.has("if")) {
      SchemaCheck condition = new SchemaCheck(root);
      condition.regexCache = regexCache;
      condition.work = work;
      condition.regexWork = regexWork;
      condition.walk(s.get("if"), d, path, depth + 1, new HashSet<>(refs));
      work = condition.work;
      regexWork = condition.regexWork;
      regexUsed |= condition.regexUsed;
      if (!condition.issues.isEmpty()) {
        if (s.has("else")) walk(s.get("else"), d, path, depth + 1, new HashSet<>(refs));
      } else if (condition.unsupported.isEmpty()) {
        if (s.has("then")) walk(s.get("then"), d, path, depth + 1, new HashSet<>(refs));
      } else if (!s.has("then") && !s.has("else")) {
        /* no branch can affect result */
      } else unknown(path, "incomplete if condition;branch not chosen");
    }
    if (s.has("not")) {
      SchemaCheck c = new SchemaCheck(root);
      c.regexCache = regexCache;
      c.work = work;
      c.regexWork = regexWork;
      c.walk(s.get("not"), d, path, depth + 1, new HashSet<>(refs));
      work = c.work;
      regexWork = c.regexWork;
      regexUsed |= c.regexUsed;
      if (!c.unsupported.isEmpty()) unknown(path, "incomplete not");
      else if (c.issues.isEmpty()) issue(path, "not");
    }
  }

  com.google.re2j.Pattern regex(String text, String path) {
    regexUsed = true;
    try {
      if (
        text.length() > 1024 ||
        text.contains("(?") ||
        text.contains("[:") ||
        text.contains("[.") ||
        text.contains("[=")
      ) throw new IllegalArgumentException();
      for (int i = 0; i < text.length(); i++) {
        char ch = text.charAt(i);
        if (ch < 32 || ch > 126) throw new IllegalArgumentException();
        if (ch == '\\') {
          if (++i >= text.length()) throw new IllegalArgumentException();
          char next = text.charAt(i);
          if (Character.isLetterOrDigit(next)) throw new IllegalArgumentException();
        }
      }
      var p = regexCache.get(text);
      if (p == null) {
        if (regexCache.size() >= 64) throw new IllegalArgumentException();
        p = com.google.re2j.Pattern.compile(text);
        if (p.programSize() > 4096) throw new IllegalArgumentException();
        regexCache.put(text, p);
      }
      return p;
    } catch (Exception error) {
      unknown(path, "pattern outside ASCII RE2 subset or bounds");
      return null;
    }
  }

  Boolean search(com.google.re2j.Pattern regex, String text, String path) {
    regexUsed = true;
    regexWork += text.length() + 1;
    if (regexWork > 1000000) {
      unknown(path, "pattern cumulative input bound1M");
      return null;
    }
    for (int i = 0; i < text.length(); i++) if (text.charAt(i) < 32 || text.charAt(i) > 126) {
      unknown(path, "pattern input outside printable ASCII subset");
      return null;
    }
    return regex.matcher(text).find();
  }

  void counts(JsonNode s, String path, String min, String max, int size) {
    for (String k : List.of(min, max))
      if (s.has(k)) {
        JsonNode v = s.get(k);
        if (!v.isIntegralNumber() || !v.canConvertToInt() || v.asInt() < 0) unknown(
          path,
          "invalid count"
        );
        else if (k.equals(min) ? size < v.asInt() : size > v.asInt()) issue(path, k);
      }
  }

  static String localFragment(String ref) throws Exception {
    if (!ref.startsWith("#") || ref.length() > 65536) throw new IllegalArgumentException();
    String value = ref.substring(1);
    StringBuilder decoded = new StringBuilder();
    for (int i = 0; i < value.length(); ) {
      if (value.charAt(i) != '%') {
        char ch = value.charAt(i++);
        if (Character.isSurrogate(ch)) {
          if (
            !Character.isHighSurrogate(ch) ||
            i >= value.length() ||
            !Character.isLowSurrogate(value.charAt(i))
          ) throw new IllegalArgumentException();
          decoded.append(ch).append(value.charAt(i++));
        } else decoded.append(ch);
        continue;
      }
      java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
      while (i < value.length() && value.charAt(i) == '%') {
        if (i + 2 >= value.length()) throw new IllegalArgumentException();
        int hi = Character.digit(value.charAt(i + 1), 16),
          lo = Character.digit(value.charAt(i + 2), 16);
        if (
          hi < 0 || lo < 0 || value.charAt(i + 1) > 127 || value.charAt(i + 2) > 127
        ) throw new IllegalArgumentException();
        bytes.write(hi * 16 + lo);
        i += 3;
      }
      decoded.append(
        java.nio.charset.StandardCharsets.UTF_8.newDecoder()
          .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
          .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
          .decode(java.nio.ByteBuffer.wrap(bytes.toByteArray()))
      );
    }
    String pointer = decoded.toString();
    if (!pointer.isEmpty() && !pointer.startsWith("/")) throw new IllegalArgumentException();
    return "#" + pointer;
  }

  static boolean matches(String t, JsonNode d) {
    return switch (t) {
      case "object" -> d.isObject();
      case "array" -> d.isArray();
      case "string" -> d.isTextual();
      case "number" -> d.isNumber();
      case "integer" -> d.isNumber() && d.decimalValue().stripTrailingZeros().scale() <= 0;
      case "boolean" -> d.isBoolean();
      default -> d.isNull();
    };
  }

  static String escape(String s) {
    return s.replace("~", "~0").replace("/", "~1");
  }

  static boolean equal(JsonNode a, JsonNode b) {
    if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue()) == 0;
    if (a.isArray() && b.isArray()) {
      if (a.size() != b.size()) return false;
      for (int i = 0; i < a.size(); i++) if (!equal(a.get(i), b.get(i))) return false;
      return true;
    }
    if (a.isObject() && b.isObject()) {
      if (a.size() != b.size()) return false;
      var fields = a.fields();
      while (fields.hasNext()) {
        var f = fields.next();
        if (!b.has(f.getKey()) || !equal(f.getValue(), b.get(f.getKey()))) return false;
      }
      return true;
    }
    return a.equals(b);
  }
}
