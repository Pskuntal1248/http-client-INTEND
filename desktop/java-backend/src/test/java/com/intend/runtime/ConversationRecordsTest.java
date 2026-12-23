package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class ConversationRecordsTest {

  @TempDir
  Path temp;

  @Test
  void explicitPlaintextRoundtripAndIsolation() throws Exception {
    Store store = new Store(temp);
    var r = ConversationRecords.save(
      store,
      Json.obj().put("title", "Fixture").put("prompt", "reviewed").put("answer", "local answer")
    );
    String id = r.path("id").asText();
    assertEquals(1, ConversationRecords.list(store).size());
    assertEquals("reviewed", ConversationRecords.read(store, id).path("prompt").asText());
    assertThrows(Exception.class, () ->
      ConversationRecords.read(new Store(temp.resolve("other")), id)
    );
    ConversationRecords.delete(store, id);
    assertEquals(0, ConversationRecords.list(store).size());
  }

  @Test
  void hiddenFieldsAndPathTraversalRefused() {
    Store store = new Store(temp);
    assertThrows(Exception.class, () ->
      ConversationRecords.save(
        store,
        Json.obj().put("title", "t").put("prompt", "p").put("answer", "a").put("source", "hidden")
      )
    );
    assertThrows(Exception.class, () -> ConversationRecords.read(store, "../workspace-v3"));
  }
}
