package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.time.*;
import java.util.*;

/** Revision-checked private team snapshots. Never changes a desktop's active local workspace. */
final class AccountTeams implements AutoCloseable {

  final Path path;
  final java.nio.channels.FileChannel lockChannel;
  final java.nio.channels.FileLock lock;
  ObjectNode state;
  static final Set<String> ROLES = Set.of("owner", "editor", "viewer");

  AccountTeams(Path directory) throws Exception {
    Json.require(!Files.isSymbolicLink(directory), "Team directory cannot be a symlink");
    Files.createDirectories(directory);
    try {
      Files.setPosixFilePermissions(
        directory,
        java.nio.file.attribute.PosixFilePermissions.fromString("rwx------")
      );
    } catch (UnsupportedOperationException ignored) {}
    path = directory.resolve("teams-v1.json");
    Path lockPath = directory.resolve("teams.lock");
    Json.require(
      !Files.isSymbolicLink(path) && !Files.isSymbolicLink(lockPath),
      "Team store cannot be a symlink"
    );
    lockChannel = java.nio.channels.FileChannel.open(
      lockPath,
      StandardOpenOption.CREATE,
      StandardOpenOption.WRITE
    );
    Store.privateFile(lockPath);
    java.nio.channels.FileLock acquired = null;
    try {
      acquired = lockChannel.tryLock();
      Json.require(acquired != null, "Team store already open");
      if (Files.exists(path)) {
        Json.require(Files.size(path) <= 20 * 1024 * 1024, "Team store exceeds bound");
        JsonNode loaded = Json.M.readTree(Files.readAllBytes(path));
        validateState(loaded);
        state = (ObjectNode) loaded;
        Store.privateFile(path);
      } else {
        state = Json.obj().put("version", 1);
        state.set("teams", Json.obj());
      }
      lock = acquired;
    } catch (Exception e) {
      if (acquired != null) acquired.release();
      lockChannel.close();
      throw e;
    }
  }

  public synchronized void close() throws Exception {
    lock.release();
    lockChannel.close();
  }

  static void validateState(JsonNode loaded) {
    Json.require(
      loaded != null &&
        loaded.isObject() &&
        loaded.path("version").asInt() == 1 &&
        loaded.path("teams").isObject() &&
        loaded.path("teams").size() <= 100,
      "Invalid team store"
    );
    for (JsonNode team : loaded.path("teams")) {
      Json.require(
        team.isObject() &&
          !Json.text(team, "name").isBlank() &&
          Json.text(team, "name").length() <= 100 &&
          team.path("revision").isIntegralNumber() &&
          team.path("revision").asLong() >= 0 &&
          team.path("revision").asLong() <= Integer.MAX_VALUE &&
          team.path("members").isObject() &&
          team.path("members").size() > 0 &&
          team.path("members").size() <= 100 &&
          team.path("invites").isObject() &&
          team.path("invites").size() <= 100 &&
          team.path("audit").isArray() &&
          team.path("audit").size() <= 200,
        "Invalid team record"
      );
      boolean owner = false;
      var members = team.path("members").fields();
      while (members.hasNext()) {
        var e = members.next();
        Json.require(
          e.getKey().matches("[A-Za-z0-9_-]{43}") && ROLES.contains(e.getValue().asText()),
          "Invalid team member"
        );
        owner |= e.getValue().asText().equals("owner");
      }
      Json.require(owner, "Team has no owner");
      for (JsonNode i : team.path("invites"))
        Json.require(
          Json.text(i, "userId").matches("[A-Za-z0-9_-]{43}") &&
            Set.of("editor", "viewer").contains(Json.text(i, "role")) &&
            i.path("expiresAt").isIntegralNumber(),
          "Invalid invitation"
        );
      if (team.has("snapshot")) {
        Json.validateWorkspace(team.path("snapshot"));
        Json.require(
          Json.clean(team.path("snapshot")).equals(team.path("snapshot")),
          "Unredacted stored snapshot"
        );
      }
    }
  }

  synchronized ObjectNode dispatch(
    String action,
    JsonNode args,
    AccountService.Session session
  ) throws Exception {
    String user = session.user();
    if (action.equals("list")) {
      ArrayNode teams = Json.arr();
      state
        .path("teams")
        .fields()
        .forEachRemaining(e -> {
          if (e.getValue().path("members").has(user)) teams.add(
            summary(e.getKey(), e.getValue(), user)
          );
        });
      return Json.obj().set("teams", teams);
    }
    ObjectNode next = state.deepCopy(),
      teams = (ObjectNode) next.path("teams");
    if (action.equals("create")) {
      Json.require(teams.size() < 100, "Team count bound reached");
      String name = Json.text(args, "name");
      Json.require(!name.isBlank() && name.length() <= 100, "Team name required,100chars max");
      String id = UUID.randomUUID().toString();
      ObjectNode team = Json.obj().put("name", name).put("revision", 0);
      team.set("members", Json.obj().put(user, "owner"));
      team.set("invites", Json.obj());
      team.set("audit", Json.arr());
      teams.set(id, team);
      audit(team, user, "created");
      save(next);
      return summary(id, team, user);
    }
    String id = Json.text(args, "teamId");
    JsonNode found = teams.path(id);
    Json.require(found.isObject(), "Team unavailable");
    ObjectNode team = (ObjectNode) found;
    if (action.equals("accept")) {
      String invite = Json.text(args, "inviteId");
      JsonNode pending = team.path("invites").path(invite);
      Json.require(
        pending.isObject() &&
          Json.text(pending, "userId").equals(user) &&
          pending.path("expiresAt").asLong() > Instant.now().getEpochSecond() &&
          team.path("members").size() < 100 &&
          !team.path("members").has(user),
        "Invitation unavailable for this account"
      );
      ((ObjectNode) team.path("members")).put(user, Json.text(pending, "role"));
      ((ObjectNode) team.path("invites")).remove(invite);
      audit(team, user, "invite-accepted");
      save(next);
      return summary(id, team, user);
    }
    String role = Json.text(team.path("members"), user);
    Json.require(ROLES.contains(role), "Team unavailable");
    if (action.equals("read")) {
      ObjectNode out = summary(id, team, user);
      if (team.has("snapshot")) out.set("snapshot", team.path("snapshot").deepCopy());
      return out;
    }
    if (action.equals("audit")) return Json.obj().set("audit", team.path("audit").deepCopy());
    if (action.equals("publish")) {
      Json.require(Set.of("owner", "editor").contains(role), "This role cannot publish");
      Json.require(
        args.path("expectedRevision").isIntegralNumber() &&
          args.path("expectedRevision").asLong() == team.path("revision").asLong(),
        "Team revision changed. Review before retrying;no overwrite"
      );
      JsonNode snapshot = args.path("snapshot");
      Json.validateWorkspace(snapshot);
      JsonNode clean = Json.clean(snapshot);
      Json.require(
        clean.equals(snapshot),
        "Snapshot must be portable/redacted;secret fields refused"
      );
      Json.require(
        Json.M.writeValueAsBytes(clean).length <= 512 * 1024,
        "Team snapshot exceeds512KiB"
      );
      long revision = team.path("revision").asLong();
      Json.require(revision < Integer.MAX_VALUE, "Revision bound reached");
      team.put("revision", revision + 1);
      team.set("snapshot", clean.deepCopy());
      audit(team, user, "snapshot-published");
      save(next);
      return summary(id, team, user);
    }
    Json.require(role.equals("owner"), "Owner role required");
    ObjectNode members = (ObjectNode) team.path("members"),
      invites = (ObjectNode) team.path("invites");
    if (action.equals("invite")) {
      var expired = invites.fields();
      while (expired.hasNext())
        if (
          expired.next().getValue().path("expiresAt").asLong() <= Instant.now().getEpochSecond()
        ) expired.remove();
      String target = Json.text(args, "userId"),
        targetRole = Json.text(args, "role");
      Json.require(
        target.matches("[A-Za-z0-9_-]{43}") &&
          !members.has(target) &&
          Set.of("editor", "viewer").contains(targetRole),
        "Choose exact account ID and editor/viewer role"
      );
      Json.require(
        invites.size() < 100 && members.size() < 100,
        "Team member/invite bound reached"
      );
      boolean duplicate = false;
      for (JsonNode i : invites) if (Json.text(i, "userId").equals(target)) duplicate = true;
      Json.require(!duplicate, "Invitation already pending");
      String invite = UUID.randomUUID().toString();
      invites.set(
        invite,
        Json.obj()
          .put("userId", target)
          .put("role", targetRole)
          .put("expiresAt", Instant.now().getEpochSecond() + 86400)
      );
      audit(team, user, "invite-created");
      save(next);
      return Json.obj()
        .put("teamId", id)
        .put("inviteId", invite)
        .put("userId", target)
        .put("role", targetRole)
        .put(
          "notice",
          "No email or message sent. Share this invitation only after recipient approval."
        );
    }
    if (action.equals("cancelInvite")) {
      Json.require(invites.has(Json.text(args, "inviteId")), "Invitation unavailable");
      invites.remove(Json.text(args, "inviteId"));
      audit(team, user, "invite-cancelled");
      save(next);
      return summary(id, team, user);
    }
    if (action.equals("members")) {
      ObjectNode out = Json.obj();
      out.set("members", members.deepCopy());
      out.set("invites", invites.deepCopy());
      return out;
    }
    if (action.equals("changeRole") || action.equals("remove")) {
      String target = Json.text(args, "userId");
      Json.require(members.has(target), "Member unavailable");
      String desired = action.equals("remove") ? "" : Json.text(args, "role");
      Json.require(action.equals("remove") || ROLES.contains(desired), "Unknown role");
      if (Json.text(members, target).equals("owner") && !desired.equals("owner")) {
        int owners = 0;
        for (JsonNode r : members) if (r.asText().equals("owner")) owners++;
        Json.require(owners > 1, "Cannot remove or demote last owner");
      }
      if (action.equals("remove")) members.remove(target);
      else members.put(target, desired);
      audit(team, user, action.equals("remove") ? "member-removed" : "role-changed");
      save(next);
      return summary(id, team, user);
    }
    throw new IllegalArgumentException("Unknown team action");
  }

  static ObjectNode summary(String id, JsonNode team, String user) {
    return Json.obj()
      .put("teamId", id)
      .put("name", Json.text(team, "name"))
      .put("revision", team.path("revision").asLong())
      .put("role", Json.text(team.path("members"), user))
      .put("hasSnapshot", team.has("snapshot"))
      .put(
        "notice",
        "Private service snapshot,not active local workspace. No automatic synchronization."
      );
  }

  static void audit(ObjectNode team, String user, String action) {
    ArrayNode audit = (ArrayNode) team.path("audit");
    while (audit.size() >= 200) audit.remove(0);
    audit.add(
      Json.obj()
        .put("actor", user)
        .put("action", action)
        .put("at", Instant.now().getEpochSecond())
        .put("revision", team.path("revision").asLong())
    );
  }

  void save(ObjectNode next) throws Exception {
    validateState(next);
    byte[] bytes = Json.M.writeValueAsBytes(next);
    Json.require(bytes.length <= 20 * 1024 * 1024, "Team store exceeds20MiB;no change");
    Path temporary = Files.createTempFile(path.getParent(), ".team-", ".pending");
    try {
      Store.privateFile(temporary);
      Files.write(temporary, bytes, StandardOpenOption.TRUNCATE_EXISTING);
      Store.force(temporary);
      Store.replace(temporary, path);
      state = next;
    } finally {
      Files.deleteIfExists(temporary);
    }
  }
}
