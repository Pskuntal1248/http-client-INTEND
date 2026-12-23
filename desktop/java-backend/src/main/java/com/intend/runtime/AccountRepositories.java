package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.*;
import java.time.*;
import java.util.*;

/** Separate exact reviewed, personal-account GitHub App read-only source connection. */
final class AccountRepositories {

  final AccountService service;
  final String api, appId;
  final PrivateKey key;
  final Map<String, Review> reviews = new HashMap<>();

  record Review(
    String user,
    String owner,
    String repo,
    String branch,
    String commit,
    String installation,
    List<File> files,
    String digest,
    long expires
  ) {}

  record File(String path, String sha, long size) {}

  record Grant(String token, long expires) {}

  AccountRepositories(AccountService service, JsonNode config) throws Exception {
    this.service = service;
    if (config.isMissingNode() || config.isNull()) {
      api = "";
      appId = "";
      key = null;
      return;
    }
    api = AccountService.endpoint(config, "api").replaceAll("/$", "");
    appId = AccountService.required(config, "appId");
    Json.require(appId.matches("[0-9]{1,20}"), "GitHub App numeric ID required");
    String keyPath = AccountService.required(config, "privateKeyPath");
    Path p = Path.of(keyPath);
    Json.require(Files.size(p) <= 16384, "App signing key exceeds bound");
    String pem = Files.readString(p);
    Json.require(
      pem.startsWith("-----BEGIN PRIVATE KEY-----"),
      "PKCS8 RSA app signing key required"
    );
    byte[] bytes = Base64.getMimeDecoder().decode(
      pem.replace("-----BEGIN PRIVATE KEY-----", "").replace("-----END PRIVATE KEY-----", "")
    );
    key = KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(bytes));
  }

  synchronized ObjectNode dispatch(
    String path,
    JsonNode args,
    AccountService.Session session
  ) throws Exception {
    Json.require(!api.isEmpty(), "Separate read-only GitHub App connection not configured");
    Json.require(
      session.provider().equals("github"),
      "Separate GitHub identity sign-in required;Google sign-in does not grant repository access"
    );
    reviews.values().removeIf(r -> r.expires < Instant.now().getEpochSecond());
    if (path.equals("/repo/cancel")) {
      Review r = reviews.get(Json.text(args, "ticket"));
      if (r != null && r.user.equals(session.user())) reviews.remove(Json.text(args, "ticket"));
      return Json.obj().put("cancelled", true);
    }
    if (path.equals("/repo/prepare")) return prepare(args, session);
    Json.require(path.equals("/repo/fetch"), "Unknown repository action");
    String ticket = Json.text(args, "ticket");
    Review r = reviews.remove(ticket);
    Json.require(
      r != null &&
        r.expires >= Instant.now().getEpochSecond() &&
        r.user.equals(session.user()) &&
        r.digest.equals(Json.text(args, "digest")),
      "Repository review expired or mismatched"
    );
    Grant grant = grant(r.owner, r.repo, r.installation, session);
    JsonNode head = read(
      "/repos/" + r.owner + "/" + r.repo + "/commits/" + segment(r.branch),
      grant.token
    );
    Json.require(Json.text(head, "sha").equals(r.commit), "Repository branch changed;review again");
    ArrayNode files = Json.arr();
    long total = 0;
    for (File f : r.files) {
      JsonNode blob = read("/repos/" + r.owner + "/" + r.repo + "/git/blobs/" + f.sha, grant.token);
      Json.require(
        Json.text(blob, "encoding").equals("base64") &&
          blob.path("size").asLong(-1) == f.size &&
          Json.text(blob, "sha").equals(f.sha),
        "Repository blob metadata changed"
      );
      byte[] bytes = Base64.getMimeDecoder().decode(Json.text(blob, "content"));
      Json.require(
        bytes.length == f.size && (total += bytes.length) <= 512 * 1024,
        "Repository source bytes exceed reviewed bounds"
      );
      byte[] prefix = ("blob " + bytes.length + "\0").getBytes(StandardCharsets.US_ASCII);
      MessageDigest sha = MessageDigest.getInstance("SHA-1");
      sha.update(prefix);
      sha.update(bytes);
      Json.require(
        HexFormat.of().formatHex(sha.digest()).equals(f.sha),
        "Repository blob content hash mismatch"
      );
      files.add(
        Json.obj().put("path", f.path).put("base64", Base64.getEncoder().encodeToString(bytes))
      );
    }
    ObjectNode out = Json.obj()
      .put("commit", r.commit)
      .put("repository", r.owner + "/" + r.repo)
      .put(
        "notice",
        "Read-only selected Java/Python source copy. No code execution or AI disclosure. Not full repository clone."
      );
    out.set("files", files);
    return out;
  }

  ObjectNode prepare(JsonNode args, AccountService.Session session) throws Exception {
    Json.require(reviews.size() < 100, "Too many repository reviews");
    String owner = Json.text(args, "owner"),
      repo = Json.text(args, "repository");
    Json.require(
      owner.matches("[A-Za-z0-9][A-Za-z0-9-]{0,38}") &&
        repo.matches("[A-Za-z0-9_.-]{1,100}") &&
        !repo.equals(".") &&
        !repo.equals(".."),
      "Choose GitHub owner/repository"
    );
    JsonNode install = read("/repos/" + owner + "/" + repo + "/installation", appJwt());
    Json.require(
      Json.text(install.path("account"), "type").equals("User") &&
        install.path("account").path("id").asText().equals(session.subject()),
      "Only the signed-in GitHub user's personal installation is supported;organization/delegated access is not inferred"
    );
    String installation = install.path("id").asText();
    Json.require(installation.matches("[0-9]{1,20}"), "Invalid installation id");
    Grant grant = grant(owner, repo, installation, session);
    JsonNode metadata = read("/repos/" + owner + "/" + repo, grant.token);
    String branch = Json.text(metadata, "default_branch");
    Json.require(!branch.isBlank() && branch.length() <= 255, "Repository default branch missing");
    JsonNode head = read(
      "/repos/" + owner + "/" + repo + "/commits/" + segment(branch),
      grant.token
    );
    String commit = Json.text(head, "sha");
    Json.require(commit.matches("[0-9a-f]{40}"), "Repository commit format unsupported");
    String tree = Json.text(head.path("commit").path("tree"), "sha");
    Json.require(tree.matches("[0-9a-f]{40}"), "Repository tree missing");
    JsonNode inventory = read(
      "/repos/" + owner + "/" + repo + "/git/trees/" + tree + "?recursive=1",
      grant.token
    );
    Json.require(
      !inventory.path("truncated").asBoolean() &&
        inventory.path("tree").isArray() &&
        inventory.path("tree").size() <= 2000,
      "Repository inventory truncated or exceeds2000entries"
    );
    List<File> files = new ArrayList<>();
    Set<String> unique = new HashSet<>();
    int omitted = 0;
    long total = 0;
    for (JsonNode entry : inventory.path("tree")) {
      String path = Json.text(entry, "path"),
        type = Json.text(entry, "type");
      if (!type.equals("blob") || !(path.endsWith(".java") || path.endsWith(".py"))) {
        omitted++;
        continue;
      }
      Json.require(
        path.length() <= 500 &&
          !path.startsWith("/") &&
          !path.contains("\\") &&
          Arrays.stream(path.split("/", -1)).noneMatch(
            p ->
              p.isEmpty() ||
              p.equals(".") ||
              p.equals("..") ||
              p.startsWith(".") ||
              Set.of("node_modules", "target", "dist", "build", "vendor", "__pycache__").contains(p)
          ) &&
          path.split("/").length <= 12 &&
          SourceView.permitted(Path.of(path)) &&
          unique.add(path),
        "Unsafe or duplicate repository source path"
      );
      Json.require(
        Json.text(entry, "mode").equals("100644") || Json.text(entry, "mode").equals("100755"),
        "Source links/special files refused"
      );
      long size = entry.path("size").asLong(-1);
      String sha = Json.text(entry, "sha");
      Json.require(
        size >= 0 &&
          size <= 128 * 1024 &&
          sha.matches("[0-9a-f]{40}") &&
          files.size() < 20 &&
          (total += size) <= 512 * 1024,
        "Selected repository source exceeds20files/128KiBperfile/512KiBtotal;no partial import"
      );
      files.add(new File(path, sha, size));
    }
    Json.require(!files.isEmpty(), "No supported Java/Python source in repository inventory");
    files.sort(Comparator.comparing(File::path));
    ArrayNode selected = Json.arr();
    for (File f : files)
      selected.add(Json.obj().put("path", f.path).put("sha", f.sha).put("bytes", f.size));
    ObjectNode exact = Json.obj()
      .put("repository", owner + "/" + repo)
      .put("branch", branch)
      .put("commit", commit)
      .put("omittedEntries", omitted)
      .put("bytes", total)
      .put(
        "notice",
        "Selected Java/Python source only. Names and source may be private. Download to managed read-only local copy only,no execution or AI disclosure.20files/512KiBtotal;not a full repository."
      );
    exact.set("files", selected);
    String digest = AccountService.hash(exact.toString()),
      ticket = AccountService.random();
    reviews.put(
      ticket,
      new Review(
        session.user(),
        owner,
        repo,
        branch,
        commit,
        installation,
        files,
        digest,
        Instant.now().getEpochSecond() + 120
      )
    );
    return Json.obj().put("ticket", ticket).put("digest", digest).set("review", exact);
  }

  Grant grant(
    String owner,
    String repo,
    String installation,
    AccountService.Session session
  ) throws Exception {
    JsonNode current = read("/repos/" + owner + "/" + repo + "/installation", appJwt());
    Json.require(
      current.path("id").asText().equals(installation) &&
        Json.text(current.path("account"), "type").equals("User") &&
        current.path("account").path("id").asText().equals(session.subject()),
      "Installation identity changed"
    );
    ObjectNode body = Json.obj();
    body.set("repositories", Json.arr().add(repo));
    body.set("permissions", Json.obj().put("contents", "read").put("metadata", "read"));
    JsonNode result = request(
      "/app/installations/" + installation + "/access_tokens",
      appJwt(),
      body
    );
    JsonNode permissions = result.path("permissions");
    Json.require(
      permissions.isObject() &&
        Json.text(permissions, "contents").equals("read") &&
        Json.text(permissions, "metadata").equals("read") &&
        permissions.size() == 2,
      "Returned repository permissions are not exact read-only contents/metadata"
    );
    JsonNode allowed = result.path("repositories");
    Json.require(
      allowed.isArray() &&
        allowed.size() == 1 &&
        Json.text(allowed.get(0), "full_name").equalsIgnoreCase(owner + "/" + repo),
      "Returned token repository scope differs"
    );
    long expiry = Instant.parse(Json.text(result, "expires_at")).getEpochSecond(),
      now = Instant.now().getEpochSecond();
    Json.require(expiry > now && expiry <= now + 3660, "Invalid installation token expiry");
    return new Grant(AccountService.required(result, "token"), expiry);
  }

  String appJwt() throws Exception {
    long now = Instant.now().getEpochSecond();
    String h = Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString("{\"alg\":\"RS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.US_ASCII)),
      c = Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString(
          Json.M.writeValueAsBytes(
            Json.obj()
              .put("iat", now - 30)
              .put("exp", now + 300)
              .put("iss", appId)
          )
        ),
      data = h + "." + c;
    Signature s = Signature.getInstance("SHA256withRSA");
    s.initSign(key);
    s.update(data.getBytes(StandardCharsets.US_ASCII));
    return data + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(s.sign());
  }

  static String segment(String s) {
    return AccountService.enc(s).replace("+", "%20");
  }

  JsonNode read(String path, String token) throws Exception {
    return request(path, token, null);
  }

  JsonNode request(String path, String token, JsonNode body) throws Exception {
    HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(api + path))
      .timeout(Duration.ofSeconds(15))
      .header("Accept", "application/vnd.github+json")
      .header("Authorization", "Bearer " + token)
      .header("X-GitHub-Api-Version", "2022-11-28");
    HttpRequest r =
      body == null
        ? b.GET().build()
        : b
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofByteArray(Json.M.writeValueAsBytes(body)))
            .build();
    if (body == null) return service.fetch(r);
    HttpResponse<java.io.InputStream> response = service.http.send(
      r,
      HttpResponse.BodyHandlers.ofInputStream()
    );
    try (var stream = response.body()) {
      byte[] bytes = stream.readNBytes(AccountService.LIMIT + 1);
      Json.require(
        response.statusCode() == 201 && bytes.length <= AccountService.LIMIT,
        "Installation token request refused"
      );
      JsonNode n = Json.M.readTree(bytes);
      Json.require(n != null && n.isObject(), "Installation token JSON required");
      return n;
    }
  }
}
