package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.sun.source.tree.*;
import com.sun.source.util.*;
import java.io.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.tools.*;

/** Syntax only: no analyze,compile,annotation processing,class loading or project execution. */
final class JavaSource {

  static final String SPRING = "org.springframework.web.bind.annotation.";
  static final Set<String> MAPPINGS = Set.of(
    "GetMapping",
    "PostMapping",
    "PutMapping",
    "PatchMapping",
    "DeleteMapping",
    "RequestMapping"
  );
  static final Map<String, String> METHODS = Map.of(
    "GetMapping",
    "GET",
    "PostMapping",
    "POST",
    "PutMapping",
    "PUT",
    "PatchMapping",
    "PATCH",
    "DeleteMapping",
    "DELETE"
  );
  static final Set<String> HTTP = Set.of(
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "HEAD",
    "OPTIONS"
  );

  static ObjectNode analyze(String name, String text) throws Exception {
    Json.require(
      text.getBytes(StandardCharsets.UTF_8).length <= 65536 && name.length() <= 500,
      "Java source bound64KB/name500"
    );
    var compiler = ToolProvider.getSystemJavaCompiler();
    Json.require(
      compiler != null,
      "Java syntax parser unavailable in this runtime;no source executed"
    );
    var diagnostics = new DiagnosticCollector<JavaFileObject>();
    ArrayNode routes = Json.arr(),
      issues = Json.arr();
    boolean[] bounded = { false };
    JavaFileObject source = new SimpleJavaFileObject(
      URI.create("string:///Reviewed.java"),
      JavaFileObject.Kind.SOURCE
    ) {
      public CharSequence getCharContent(boolean ignore) {
        return text;
      }
    };
    try (
      var manager = compiler.getStandardFileManager(
        diagnostics,
        Locale.ROOT,
        StandardCharsets.UTF_8
      )
    ) {
      manager.setLocation(StandardLocation.CLASS_PATH, List.of());
      manager.setLocation(StandardLocation.SOURCE_PATH, List.of());
      var task = (JavacTask) compiler.getTask(
        new StringWriter(),
        manager,
        diagnostics,
        List.of("-proc:none", "-source", "17"),
        null,
        List.of(source)
      );
      var units = task.parse();
      if (
        diagnostics
          .getDiagnostics()
          .stream()
          .anyMatch(d -> d.getKind() == Diagnostic.Kind.ERROR)
      ) {
        issues.add(
          Json.obj()
            .put("code", "unparseable-java17")
            .put(
              "line",
              diagnostics
                .getDiagnostics()
                .stream()
                .filter(d -> d.getKind() == Diagnostic.Kind.ERROR)
                .findFirst()
                .get()
                .getLineNumber()
            )
        );
      } else for (var unit : units) {
        Map<String, String> imports = new HashMap<>();
        for (var i : unit.getImports())
          if (!i.isStatic()) {
            String q = i.getQualifiedIdentifier().toString();
            if (!q.endsWith(".*")) imports.put(q.substring(q.lastIndexOf('.') + 1), q);
          }
        Set<String> local = new HashSet<>();
        new TreeScanner<Void, Void>() {
          public Void visitClass(ClassTree t, Void p) {
            local.add(t.getSimpleName().toString());
            return super.visitClass(t, p);
          }
        }.scan(unit, null);
        var positions = Trees.instance(task).getSourcePositions();
        for (Tree top : unit.getTypeDecls())
          if (top instanceof ClassTree cls) {
            boolean controller = false;
            for (var a : cls.getModifiers().getAnnotations()) {
              String q = qualified(a, imports, local);
              if (
                q.equals(SPRING + "RestController") ||
                q.equals("org.springframework.stereotype.Controller")
              ) controller = true;
            }
            if (!controller) {
              if (hasMapping(cls)) issues.add(
                Json.obj()
                  .put("code", "unverified-controller-or-import")
                  .put("line", line(unit, positions, cls))
              );
              continue;
            }
            if (
              cls.getKind() != Tree.Kind.CLASS ||
              cls.getModifiers().getFlags().contains(javax.lang.model.element.Modifier.ABSTRACT) ||
              cls.getExtendsClause() != null ||
              !cls.getImplementsClause().isEmpty()
            ) {
              issues.add(
                Json.obj()
                  .put("code", "inherited-or-nonclass-controller-unsupported")
                  .put("line", line(unit, positions, cls))
              );
              continue;
            }
            List<AnnotationTree> classMaps = mappings(cls.getModifiers(), imports, local);
            List<String> prefixes = List.of("");
            try {
              if (classMaps.size() > 1) throw new IllegalArgumentException(
                "multiple-class-mappings"
              );
              if (classMaps.size() == 1) {
                if (
                  !qualified(classMaps.get(0), imports, local).equals(SPRING + "RequestMapping")
                ) throw new IllegalArgumentException("invalid-class-mapping");
                prefixes = mapping(classMaps.get(0), imports, local, true).paths;
              }
            } catch (IllegalArgumentException unsupported) {
              issues.add(
                Json.obj()
                  .put("code", unsupported.getMessage())
                  .put("line", line(unit, positions, cls))
              );
              continue;
            }
            for (Tree member : cls.getMembers())
              if (member instanceof MethodTree method) {
                List<AnnotationTree> maps = mappings(method.getModifiers(), imports, local);
                if (maps.isEmpty()) continue;
                try {
                  Json.require(maps.size() == 1, "multiple-method-mappings");
                  Json.require(
                    method.getBody() != null &&
                      !method
                        .getModifiers()
                        .getFlags()
                        .contains(javax.lang.model.element.Modifier.STATIC),
                    "abstract-or-static-handler-unsupported"
                  );
                  Mapping m = mapping(maps.get(0), imports, local, false);
                  for (String prefix : prefixes)
                    for (String path : m.paths)
                      for (String verb : m.methods) {
                        if (routes.size() >= 30) {
                          bounded[0] = true;
                          break;
                        }
                        String joined = join(prefix, path);
                        Json.require(joined.length() <= 1024, "combined-path-bound1024");
                        routes.add(
                          Json.obj()
                            .put("method", verb)
                            .put("path", joined)
                            .put("line", line(unit, positions, method))
                            .put("function", cls.getSimpleName() + "." + method.getName())
                            .put("framework", "spring-literal-java17")
                            .put(
                              "confidence",
                              "Syntax-only literal Spring annotation candidate; bean registration,security,inputs,context path and runtime mapping unverified"
                            )
                        );
                      }
                } catch (IllegalArgumentException unsupported) {
                  if (issues.size() < 100) issues.add(
                    Json.obj()
                      .put("code", unsupported.getMessage())
                      .put("line", line(unit, positions, method))
                  );
                }
              }
          }
      }
    }
    ObjectNode out = Json.obj()
      .put("engine", "java-syntax-source-v1")
      .put("name", name)
      .put("routesBounded", bounded[0] || routes.size() >= 30)
      .put("modelCalls", 0)
      .put("requestsSent", 0);
    out.set("routes", routes);
    out.set("issues", issues);
    out.set(
      "limits",
      Json.arr()
        .add(
          "Java17 syntax only. Explicit standard Spring imports or fully qualified annotations; no wildcard-import/type resolution."
        )
        .add(
          "No imports,annotation processing,compile,class loading,project execution,network or model call. No proof of deployed routes,auth,base URL or complete coverage."
        )
        .add(
          "Only top-level noninherited concrete controllers,one literal class path mapping and one standard method mapping. Constants,expressions,custom/meta annotations,conditions,media types,versioning and inherited configuration unsupported."
        )
        .add(
          "At most30 candidates/file. Parameterized/wildcard paths require manual review and cannot become direct runnable drafts."
        )
    );
    return out;
  }

  record Mapping(List<String> paths, List<String> methods) {}

  static String qualified(AnnotationTree a, Map<String, String> imports, Set<String> local) {
    String q = a.getAnnotationType().toString();
    return q.contains(".") ? q : local.contains(q) ? "" : imports.getOrDefault(q, "");
  }

  static List<AnnotationTree> mappings(
    ModifiersTree m,
    Map<String, String> imports,
    Set<String> local
  ) {
    List<AnnotationTree> out = new ArrayList<>();
    for (var a : m.getAnnotations()) {
      String q = qualified(a, imports, local);
      if (q.startsWith(SPRING) && MAPPINGS.contains(q.substring(SPRING.length()))) out.add(a);
    }
    return out;
  }

  static boolean hasMapping(ClassTree c) {
    for (var member : c.getMembers())
      if (member instanceof MethodTree m) for (var a : m.getModifiers().getAnnotations())
        if (
          MAPPINGS.contains(
            a
              .getAnnotationType()
              .toString()
              .substring(a.getAnnotationType().toString().lastIndexOf('.') + 1)
          )
        ) return true;
    return false;
  }

  static Mapping mapping(
    AnnotationTree a,
    Map<String, String> imports,
    Set<String> local,
    boolean type
  ) {
    Map<String, ExpressionTree> args = new LinkedHashMap<>();
    for (var e : a.getArguments()) {
      String key = "value";
      ExpressionTree value = e;
      if (e instanceof AssignmentTree assign) {
        key = assign.getVariable().toString();
        value = assign.getExpression();
      }
      Json.require(args.put(key, value) == null, "duplicate-mapping-attribute");
    }
    Json.require(
      args
        .keySet()
        .stream()
        .allMatch(k -> Set.of("path", "value", "method").contains(k)),
      "mapping-conditions-or-attributes-unsupported"
    );
    Json.require(
      !args.containsKey("value") || !args.containsKey("path"),
      "conflicting-path-aliases"
    );
    List<String> paths = args.containsKey("path")
      ? strings(args.get("path"))
      : args.containsKey("value")
        ? strings(args.get("value"))
        : List.of("");
    if (paths.isEmpty()) paths = List.of("");
    for (String p : paths)
      Json.require(
        p.length() <= 512 &&
          !p.contains("${") &&
          !p.contains("#{") &&
          p.chars().noneMatch(Character::isISOControl),
        "dynamic-or-invalid-path"
      );
    String kind = qualified(a, imports, local).substring(SPRING.length());
    List<String> verbs = new ArrayList<>();
    if (METHODS.containsKey(kind)) {
      Json.require(!args.containsKey("method") && !type, "invalid-shortcut-method-attribute");
      verbs.add(METHODS.get(kind));
    } else if (args.containsKey("method")) {
      for (var e : values(args.get("method"))) {
        Json.require(e instanceof MemberSelectTree, "literal-standard-request-method-required");
        var select = (MemberSelectTree) e;
        String owner = select.getExpression().toString(),
          resolved = owner.contains(".")
            ? owner
            : local.contains(owner)
              ? ""
              : imports.getOrDefault(owner, "");
        Json.require(
          resolved.equals(SPRING + "RequestMethod") &&
            HTTP.contains(select.getIdentifier().toString()),
          "literal-standard-request-method-required"
        );
        verbs.add(select.getIdentifier().toString());
      }
    }
    Json.require(!type || verbs.isEmpty(), "class-method-restriction-unsupported");
    Json.require(type || !verbs.isEmpty(), "unrestricted-methods-not-inferred");
    return new Mapping(paths, verbs);
  }

  static List<? extends ExpressionTree> values(ExpressionTree e) {
    return e instanceof NewArrayTree a ? a.getInitializers() : List.of(e);
  }

  static List<String> strings(ExpressionTree e) {
    List<String> out = new ArrayList<>();
    for (var v : values(e)) {
      Json.require(
        v instanceof LiteralTree && ((LiteralTree) v).getValue() instanceof String,
        "literal-mapping-path-required"
      );
      String p = (String) ((LiteralTree) v).getValue();
      Json.require(out.size() < 8, "path-alternative-bound8");
      out.add(p);
    }
    return out;
  }

  static String join(String a, String b) {
    String p = a.isEmpty() ? "" : a.startsWith("/") ? a : "/" + a;
    if (!b.isEmpty()) p = p.replaceAll("/+$", "") + "/" + b.replaceAll("^/+", "");
    return p.isEmpty() ? "/" : p;
  }

  static long line(CompilationUnitTree u, SourcePositions p, Tree t) {
    return u.getLineMap().getLineNumber(p.getStartPosition(u, t));
  }
}
