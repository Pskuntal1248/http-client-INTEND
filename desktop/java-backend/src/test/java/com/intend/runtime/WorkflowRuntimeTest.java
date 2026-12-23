package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class WorkflowRuntimeTest {

  @TempDir
  Path temp;

  @Test
  void sessionSecretAndProjectBarriers() throws Exception {
    try (var runtime = new Runtime(temp)) {
      JsonNode loaded = runtime.dispatch("load_workspace", Json.obj(), null);
      String token = Json.text(loaded, "sessionToken");
      var field = Runtime.class.getDeclaredField("engine");
      field.setAccessible(true);
      Engine e = (Engine) field.get(runtime);
      e.workflow.busy.set(true);
      assertThrows(Exception.class, () ->
        runtime.dispatch("set_secret", Json.obj().put("key", "x").put("value", "y"), token)
      );
      assertThrows(Exception.class, () -> runtime.dispatch("load_workspace", Json.obj(), null));
      assertThrows(Exception.class, () -> runtime.dispatch("begin_update", Json.obj(), token));
      assertFalse(runtime.idle(token));
      runtime.dispatch("clear_session", Json.obj(), token);
      assertTrue(e.workflow.cancelled);
      e.workflow.busy.set(false);
      runtime.secretBusy = true;
      assertThrows(Exception.class, () -> runtime.dispatch("workflow_prepare", Json.obj(), token));
      assertThrows(Exception.class, () -> runtime.dispatch("workflow_start", Json.obj(), token));
      runtime.secretBusy = false;
      assertThrows(Exception.class, () -> runtime.dispatch("workflow_poll", Json.obj(), "stale"));
    }
  }
}
