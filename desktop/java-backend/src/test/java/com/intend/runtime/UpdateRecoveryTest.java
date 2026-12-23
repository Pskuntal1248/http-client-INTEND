package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class UpdateRecoveryTest {

  @TempDir
  Path temp;

  @Test
  void rendererReloadDuringUpdateDoesNotLoseCompletionRoute() throws Exception {
    try (Runtime rt = new Runtime(temp)) {
      String first = Json.text(rt.dispatch("load_workspace", Json.obj(), null), "sessionToken");
      var ticket = rt.dispatch("begin_update", Json.obj(), first);
      String second = Json.text(rt.dispatch("load_workspace", Json.obj(), null), "sessionToken");
      assertNotEquals(first, second);
      assertThrows(Exception.class, () -> rt.dispatch("save_workspace", Json.obj(), second));
      assertThrows(Exception.class, () -> rt.dispatch("end_update", Json.obj(), first));
      rt.dispatch("end_update", ticket, first);
      assertEquals("java", Json.text(rt.dispatch("runtime_status", Json.obj(), second), "backend"));
    }
  }

  @Test
  void updateRejectsOtherProjectAndReloadReportsActualIdentity() throws Exception {
    try (Runtime rt = new Runtime(temp)) {
      String token = Json.text(rt.dispatch("load_workspace", Json.obj(), null), "sessionToken");
      var other = rt.dispatch(
        "create_project",
        Json.obj().put("name", "Other").put("description", ""),
        token
      );
      String id = Json.text(other, "id");
      var opened = rt.dispatch("load_workspace", Json.obj().put("projectId", id), null);
      token = Json.text(opened, "sessionToken");
      var ticket = rt.dispatch("begin_update", Json.obj(), token);
      assertThrows(Exception.class, () ->
        rt.dispatch("load_workspace", Json.obj().put("projectId", "default"), null)
      );
      var reload = rt.dispatch("load_workspace", Json.obj(), null);
      assertEquals(id, Json.text(reload, "projectId"));
      assertEquals("Other", reload.path("workspace").path("name").asText());
      rt.dispatch("end_update", ticket, token);
      var w = (com.fasterxml.jackson.databind.node.ObjectNode) reload.path("workspace");
      w.put("name", "Still Other");
      var args = Json.obj();
      args.set("workspace", w);
      rt.dispatch("save_workspace", args, Json.text(reload, "sessionToken"));
      assertEquals("Still Other", new Store(temp).project(id).load().path("name").asText());
      assertEquals("My workspace", new Store(temp).load().path("name").asText());
    }
  }
}
