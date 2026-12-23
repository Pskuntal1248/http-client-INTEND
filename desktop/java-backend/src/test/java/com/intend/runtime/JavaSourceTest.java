package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

class JavaSourceTest {

  String prefix =
    "import org.springframework.web.bind.annotation.RestController;import org.springframework.web.bind.annotation.RequestMapping;import org.springframework.web.bind.annotation.GetMapping;import org.springframework.web.bind.annotation.PostMapping;import org.springframework.web.bind.annotation.RequestMethod;";

  @Test
  void actualSyntaxLiteralPathsMethodsAndNoExecution() throws Exception {
    var r = JavaSource.analyze(
      "Controller.java",
      prefix +
        "@RestController @RequestMapping(\"/api\") class C {static{throw new RuntimeException(\"never execute\");}@GetMapping({\"/projects\",\"/items\"}) public String list(){return \"@GetMapping('/fake')\";}@RequestMapping(path=\"/save\",method={RequestMethod.POST,RequestMethod.PUT}) String save(){return null;}}"
    );
    assertEquals(4, r.path("routes").size());
    assertEquals("/api/projects", r.at("/routes/0/path").asText());
    assertEquals("C.list", r.at("/routes/0/function").asText());
    assertEquals("PUT", r.at("/routes/3/method").asText());
    assertEquals(0, r.path("requestsSent").asInt());
    assertTrue(r.at("/routes/0/line").asInt() > 0);
  }

  @Test
  void aliasesConditionsDynamicAndAmbiguousImportsStayQualified() throws Exception {
    for (String body : new String[] {
      "@GetMapping(PATH)",
      "@GetMapping(path=\"/x\",value=\"/y\")",
      "@GetMapping(value=\"/x\",headers=\"Authorization=PRIVATE\")",
      "@GetMapping(\"${PRIVATE}\")",
      "@GetMapping(\"/x\") @PostMapping(\"/x\")",
      "@RequestMapping(\"/any\")",
    }) {
      var r = JavaSource.analyze(
        "C.java",
        prefix + "@RestController class C {" + body + " String x(){return null;}}"
      );
      assertEquals(0, r.path("routes").size());
      assertTrue(r.path("issues").size() > 0);
      assertFalse(r.toString().contains("PRIVATE"));
    }
    var r = JavaSource.analyze(
      "C.java",
      "import org.springframework.web.bind.annotation.*; @RestController class C {@GetMapping(\"/x\")String x(){return null;}}"
    );
    assertEquals(0, r.path("routes").size());
    assertTrue(r.path("issues").size() > 0);
  }

  @Test
  void inheritedControllersInvalidSyntaxAndCommentsNotGuessed() throws Exception {
    var r = JavaSource.analyze(
      "C.java",
      prefix + "@RestController class C extends Base {@GetMapping(\"/x\")String x(){return null;}}"
    );
    assertEquals(0, r.path("routes").size());
    assertEquals("inherited-or-nonclass-controller-unsupported", r.at("/issues/0/code").asText());
    r = JavaSource.analyze(
      "C.java",
      prefix + "@RestController class C {// @GetMapping(\"/fake\")\n String x(){return null;}}"
    );
    assertEquals(0, r.path("routes").size());
    r = JavaSource.analyze(
      "C.java",
      prefix + "@RestController class C { @GetMapping(\"/x\") broken"
    );
    assertEquals(0, r.path("routes").size());
    assertEquals("unparseable-java17", r.at("/issues/0/code").asText());
  }

  @Test
  void fullyQualifiedAnnotationsAndMixedFolderSelection() throws Exception {
    var r = PythonSource.analyze(
      Json.obj()
        .put("name", "C.java")
        .put(
          "text",
          "@org.springframework.web.bind.annotation.RestController class C {@org.springframework.web.bind.annotation.GetMapping(\"/x\")String x(){return null;}}"
        )
    );
    assertEquals("java-syntax-source-v1", r.path("engine").asText());
    assertEquals(1, r.path("routes").size());
    var files = Json.arr()
      .add(
        Json.obj()
          .put("name", "C.java")
          .put(
            "text",
            prefix + "@RestController class C {@GetMapping(\"/x\")String x(){return null;}}"
          )
      )
      .add(Json.obj().put("name", "a.py").put("text", "@app.get('/python')\ndef f(): pass"));
    r = PythonSource.analyzeTree(files);
    assertEquals(2, r.path("routes").size());
    assertEquals(2, r.path("filesAnalyzed").asInt());
    assertEquals(1, r.path("javaFilesAnalyzed").asInt());
    assertEquals("C.java", r.at("/routes/1/file").asText());
  }
}
