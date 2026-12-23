package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class ContractRecordsTest {

  @TempDir
  Path temp;

  @Test
  void explicitSaveReloadDeleteProjectIsolation() throws Exception {
    Store store = new Store(temp);
    String spec = new OpenApiContractTest().spec;
    var a = Json.obj()
      .put("requestId", "../../opaque-id")
      .put("text", spec)
      .put("path", "/pets")
      .put("method", "get");
    assertFalse(ContractRecords.load(store, "../../opaque-id").path("found").asBoolean());
    ContractRecords.save(store, a);
    assertEquals(
      spec,
      ContractRecords.load(store, "../../opaque-id").at("/association/text").asText()
    );
    assertFalse(
      ContractRecords.load(new Store(temp.resolve("other")), "../../opaque-id")
        .path("found")
        .asBoolean()
    );
    assertFalse(Files.exists(temp.resolve("workspace-v3.json")));
    a.put("path", "/missing");
    assertThrows(Exception.class, () -> ContractRecords.save(store, a));
    assertEquals(
      "/pets",
      ContractRecords.load(store, "../../opaque-id").at("/association/path").asText()
    );
    ContractRecords.delete(store, "../../opaque-id");
    assertFalse(ContractRecords.load(store, "../../opaque-id").path("found").asBoolean());
  }
}
