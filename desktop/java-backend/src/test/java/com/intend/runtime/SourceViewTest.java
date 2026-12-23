package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class SourceViewTest {

  @TempDir
  Path root;

  @Test
  void boundsFiltersAndStaleCapabilities() throws Exception {
    Files.writeString(root.resolve("a.py"), "print('local only')");
    Files.writeString(root.resolve("secret.json"), "private");
    Files.writeString(root.resolve(".env"), "private");
    Files.createDirectory(root.resolve("node_modules"));
    Files.writeString(root.resolve("node_modules/b.ts"), "ignored");
    var view = new SourceView();
    var list = view.open(root.toString());
    assertEquals(1, list.path("files").size());
    String id = list.path("files").get(0).path("id").asText(),
      rid = list.path("rootId").asText();
    assertTrue(view.read(rid, id).path("text").asText().contains("local only"));
    assertThrows(Exception.class, () -> view.read(rid, "../a.py"));
    view.close();
    assertThrows(Exception.class, () -> view.read(rid, id));
  }

  @Test
  void treeAnalysisAggregatesRoutesAcrossFiles() throws Exception {
    Files.writeString(root.resolve("a.py"), "@app.get(\"/items\")\ndef items():\n    return []\n");
    Files.createDirectory(root.resolve("pkg"));
    Files.writeString(
      root.resolve("pkg/b.py"),
      "@app.post(\"/items\")\ndef make():\n    return {}\n@app.get(\"/items\")\ndef dup():\n    return []\n"
    );
    Files.writeString(root.resolve("notes.txt"), "ignored");
    var view = new SourceView();
    var list = view.open(root.toString());
    JsonNode report = view.analyzeTree(list.path("rootId").asText());
    assertEquals("reviewed-java-python-static-source-v1", report.path("engine").asText());
    assertEquals(2, report.path("filesAnalyzed").asInt());
    assertEquals(3, report.path("routes").size());
    assertEquals("pkg/b.py", report.path("routes").get(1).path("file").asText());
    assertEquals(1, report.path("duplicates").size());
    view.close();
    assertThrows(Exception.class, () -> view.analyzeTree(list.path("rootId").asText()));
  }

  @Test
  void treeAnalysisResolvesLiteralRouterPrefixes() throws Exception {
    Files.writeString(
      root.resolve("api.py"),
      "from fastapi import APIRouter\nrouter = APIRouter(prefix=\"/api\")\n@router.get(\"/items\")\ndef items():\n    return []\n"
    );
    Files.writeString(
      root.resolve("main.py"),
      "from api import router\napp.include_router(router, prefix=\"/v1\")\napp.include_router(router, prefix=\"/v2\")\n"
    );
    var view = new SourceView();
    var list = view.open(root.toString());
    JsonNode report = view.analyzeTree(list.path("rootId").asText());
    assertEquals(2, report.path("routes").size());
    assertEquals("/v2/api/items", report.path("routes").get(1).path("path").asText());
    assertEquals("/v1/api/items", report.path("routes").get(0).path("path").asText());
    assertTrue(
      report
        .path("routes")
        .get(0)
        .path("confidence")
        .asText()
        .contains("resolved literal router prefix")
    );
    assertTrue(
      report
        .path("routes")
        .get(0)
        .path("confidence")
        .asText()
        .contains("reviewed literal registration candidates only")
    );
    view.close();
  }

  @Test
  void symlinkEscapeRefusedOnRead() throws Exception {
    Files.writeString(root.resolve("a.py"), "local");
    var view = new SourceView();
    var list = view.open(root.toString());
    String id = list.path("files").get(0).path("id").asText(),
      rid = list.path("rootId").asText();
    Files.delete(root.resolve("a.py"));
    Files.createSymbolicLink(root.resolve("a.py"), Path.of("/etc/passwd"));
    assertThrows(Exception.class, () -> view.read(rid, id));
  }

  @Test
  void deterministicSelectionCoverageStaleHashAndOneUse() throws Exception {
    for (int n = 49; n >= 0; n--) Files.writeString(
      root.resolve(String.format("f%02d.py", n)),
      "x=1\n"
    );
    Files.writeString(root.resolve("oversize.py"), "#".repeat(66000));
    var view = new SourceView();
    var list = view.open(root.toString());
    String rid = list.path("rootId").asText();
    var review = view.prepareTree(rid);
    assertEquals(48, review.path("selected").size());
    assertEquals("f00.py", review.at("/selected/0/name").asText());
    assertEquals("f47.py", review.at("/selected/47/name").asText());
    assertEquals(3, review.path("omitted").size());
    assertEquals(51, review.path("eligibleSourceFiles").asInt());
    String oldTicket = review.path("ticket").asText();
    Files.writeString(root.resolve("f00.py"), "x=2\n");
    assertThrows(Exception.class, () -> view.analyzeReviewed(rid, oldTicket));
    assertThrows(Exception.class, () -> view.analyzeReviewed(rid, oldTicket));
    review = view.prepareTree(rid);
    String ticket = review.path("ticket").asText();
    var result = view.analyzeReviewed(rid, ticket);
    assertEquals(48, result.path("filesAnalyzed").asInt());
    assertEquals(3, result.at("/selectionCoverage/omitted").size());
    assertFalse(result.path("selectionCoverage").has("ticket"));
    assertThrows(Exception.class, () -> view.analyzeReviewed(rid, ticket));
    view.close();
  }

  @Test
  void javaSelectionExactHashAndAnalysis() throws Exception {
    String code =
      "@org.springframework.web.bind.annotation.RestController class C {@org.springframework.web.bind.annotation.GetMapping(\"/projects\")String x(){return null;}}";
    Files.writeString(root.resolve("C.java"), code);
    var view = new SourceView();
    String id = view.open(root.toString()).path("rootId").asText();
    var review = view.prepareTree(id);
    assertEquals(1, review.path("eligibleSourceFiles").asInt());
    assertEquals("C.java", review.at("/selected/0/name").asText());
    Files.writeString(root.resolve("C.java"), code + " ");
    assertThrows(Exception.class, () -> view.analyzeReviewed(id, review.path("ticket").asText()));
    var second = view.prepareTree(id);
    var report = view.analyzeReviewed(id, second.path("ticket").asText());
    assertEquals(1, report.path("javaFilesAnalyzed").asInt());
    assertEquals("/projects", report.at("/routes/0/path").asText());
    view.close();
  }
}
