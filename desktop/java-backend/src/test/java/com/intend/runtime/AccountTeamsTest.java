package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;

class AccountTeamsTest {

  AccountTeams teams;
  Path directory;
  AccountService.Session owner, editor, viewer, outsider;
  String id;

  AccountService.Session identity(String seed) throws Exception {
    return new AccountService.Session(AccountService.hash(seed), "github", seed, 9999999999L, seed);
  }

  @BeforeEach
  void setup() throws Exception {
    directory = Files.createTempDirectory("intend-team-fixture-");
    teams = new AccountTeams(directory);
    owner = identity("owner");
    editor = identity("editor");
    viewer = identity("viewer");
    outsider = identity("outsider");
    id = teams
      .dispatch("create", Json.obj().put("name", "Fixture private team"), owner)
      .path("teamId")
      .asText();
  }

  @AfterEach
  void cleanup() throws Exception {
    teams.close();
  }

  ObjectNode args() {
    return Json.obj().put("teamId", id);
  }

  void member(AccountService.Session target, String role) throws Exception {
    ObjectNode invite = teams.dispatch(
      "invite",
      args().put("userId", target.user()).put("role", role),
      owner
    );
    teams.dispatch("accept", invite, target);
  }

  @Test
  void isolationInvitationAndPersistedRoles() throws Exception {
    assertEquals(0, teams.dispatch("list", Json.obj(), outsider).path("teams").size());
    assertThrows(Exception.class, () -> teams.dispatch("read", args(), outsider));
    ObjectNode invite = teams.dispatch(
      "invite",
      args().put("userId", editor.user()).put("role", "editor"),
      owner
    );
    assertThrows(Exception.class, () -> teams.dispatch("accept", invite, outsider));
    teams.dispatch("accept", invite, editor);
    assertThrows(Exception.class, () -> teams.dispatch("accept", invite, editor));
    teams.close();
    AccountTeams restarted = new AccountTeams(directory);
    teams = restarted;
    assertEquals("editor", restarted.dispatch("read", args(), editor).path("role").asText());
  }

  @Test
  void conditionalPublishViewerDeniedAndNoLostUpdate() throws Exception {
    member(editor, "editor");
    member(viewer, "viewer");
    ObjectNode first = args().put("expectedRevision", 0);
    first.set("snapshot", Json.clean(Json.empty()));
    assertEquals(1, teams.dispatch("publish", first, editor).path("revision").asInt());
    assertThrows(Exception.class, () -> teams.dispatch("publish", first, owner));
    ObjectNode second = args().put("expectedRevision", 1);
    second.set("snapshot", Json.clean(Json.empty()));
    assertThrows(Exception.class, () -> teams.dispatch("publish", second, viewer));
    assertEquals(1, teams.dispatch("read", args(), owner).path("revision").asInt());
    assertTrue(teams.dispatch("read", args(), viewer).has("snapshot"));
  }

  @Test
  void removedMembersLoseAccessAndLastOwnerProtected() throws Exception {
    member(editor, "editor");
    assertThrows(Exception.class, () ->
      teams.dispatch("remove", args().put("userId", owner.user()), owner)
    );
    teams.dispatch("changeRole", args().put("userId", editor.user()).put("role", "owner"), owner);
    teams.dispatch("remove", args().put("userId", owner.user()), editor);
    assertThrows(Exception.class, () -> teams.dispatch("read", args(), owner));
    assertEquals("owner", teams.dispatch("read", args(), editor).path("role").asText());
  }

  @Test
  void cancelledInvitationCannotAcceptAndMetadataOnlyAudit() throws Exception {
    ObjectNode invite = teams.dispatch(
      "invite",
      args().put("userId", viewer.user()).put("role", "viewer"),
      owner
    );
    teams.dispatch("cancelInvite", invite, owner);
    assertThrows(Exception.class, () -> teams.dispatch("accept", invite, viewer));
    String log = teams.dispatch("audit", args(), owner).toString();
    assertTrue(log.contains("invite-cancelled"));
    assertFalse(log.contains("snapshot\""));
    assertThrows(Exception.class, () -> teams.dispatch("members", args(), viewer));
  }

  @Test
  void storeLockAndInvalidPersistedDataRefused() throws Exception {
    assertThrows(Exception.class, () -> new AccountTeams(directory));
    Path bad = Files.createTempDirectory("bad-team-");
    Files.writeString(bad.resolve("teams-v1.json"), "{\"version\":1,\"teams\":{\"x\":{}}}");
    assertThrows(Exception.class, () -> new AccountTeams(bad));
  }

  @Test
  void sensitiveSnapshotRefusedWithoutRevisionChange() throws Exception {
    ObjectNode snapshot = Json.empty();
    ((ArrayNode) snapshot.path("environments").get(0).path("values")).add(
      Json.pair("token", "private-value")
    );
    ObjectNode input = args().put("expectedRevision", 0);
    input.set("snapshot", snapshot);
    assertThrows(Exception.class, () -> teams.dispatch("publish", input, owner));
    assertEquals(0, teams.dispatch("read", args(), owner).path("revision").asInt());
  }
}
