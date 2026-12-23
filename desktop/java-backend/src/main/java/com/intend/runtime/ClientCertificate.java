package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.net.*;
import java.net.http.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.time.*;
import java.util.*;
import javax.net.ssl.*;

/** Session-only PKCS12 identity, per request and exact HTTPS origin. Default server trust retained. */
final class ClientCertificate {

  record Identity(String requestId, String origin, HttpClient transport) {}

  record Pending(String id, long expires, Identity identity, ObjectNode visible) {}

  final Map<String, Identity> identities = new HashMap<>();
  Pending pending;
  private String password = "";

  synchronized void password(String value) {
    password = value;
  }

  synchronized String takePassword() {
    String v = password;
    password = "";
    return v;
  }

  static String origin(String url) {
    URI u = Json.url(url, false);
    Json.require(
      u.getScheme().equals("https") && !url.contains("{{"),
      "Client certificate requires literal HTTPS URL"
    );
    return (
      "https://" +
      u.getHost().toLowerCase(Locale.ROOT) +
      ":" +
      (u.getPort() < 0 ? 443 : u.getPort())
    );
  }

  static SSLContext context(byte[] bytes, char[] password, TrustManager[] trust) throws Exception {
    Json.require(bytes.length > 0 && bytes.length <= 1024 * 1024, "PKCS12 bound1MB");
    KeyStore ks = KeyStore.getInstance("PKCS12");
    ks.load(new java.io.ByteArrayInputStream(bytes), password);
    List<String> keys = new ArrayList<>();
    var aliases = ks.aliases();
    while (aliases.hasMoreElements()) {
      String alias = aliases.nextElement();
      if (ks.isKeyEntry(alias)) keys.add(alias);
    }
    Json.require(keys.size() == 1, "PKCS12 must contain exactly one private-key identity");
    String alias = keys.get(0);
    Json.require(ks.getKey(alias, password) instanceof PrivateKey, "Private key required");
    var chain = ks.getCertificateChain(alias);
    Json.require(
      chain != null && chain.length >= 1 && chain.length <= 10,
      "Certificate chain bound1..10"
    );
    for (var cert : chain) {
      Json.require(cert instanceof X509Certificate, "X509 certificate required");
      ((X509Certificate) cert).checkValidity();
    }
    var km = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
    km.init(ks, password);
    SSLContext ctx = SSLContext.getInstance("TLS");
    ctx.init(km.getKeyManagers(), trust, null);
    return ctx;
  }

  synchronized JsonNode prepare(JsonNode args, String password) throws Exception {
    pending = null;
    Json.fields(args, Set.of("request", "data"), "client identity");
    JsonNode request = args.path("request");
    Json.validateRequest(request);
    Json.require(
      Json.text(request, "protocol").equals("http") && Json.text(request, "proxyUrl").isBlank(),
      "Client certificates support HTTP protocol without proxy only"
    );
    String id = Json.text(request, "id"),
      origin = origin(Json.text(request, "url")),
      data = Json.text(args, "data");
    Json.require(data.length() <= 1400000, "PKCS12 bound1MB");
    byte[] bytes = Base64.getDecoder().decode(data);
    char[] pass = password.toCharArray();
    try {
      SSLContext ctx = context(bytes, pass, null);
      var transport = HttpClient.newBuilder()
        .sslContext(ctx)
        .connectTimeout(Duration.ofSeconds(10))
        .followRedirects(HttpClient.Redirect.NEVER)
        .proxy(
          new ProxySelector() {
            public List<Proxy> select(URI uri) {
              return List.of(Proxy.NO_PROXY);
            }

            public void connectFailed(
              URI uri,
              java.net.SocketAddress address,
              java.io.IOException error
            ) {}
          }
        )
        .build();
      String ticket = UUID.randomUUID().toString();
      ObjectNode visible = Json.obj()
        .put("id", ticket)
        .put("expiresAt", System.currentTimeMillis() + 120000)
        .put("requestId", id)
        .put("origin", origin)
        .put(
          "pkcs12Sha256",
          HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
        )
        .put(
          "effect",
          "Install one private TLS client identity in project session for this request ID/exact origin only. Future explicit sends with saved opt-in may disclose certificate identity to this origin during TLS handshake. No network now. No proxy,redirects,OS keychain,ordinary save,export or AI disclosure. Default server trust/hostname validation retained. Restart/project switch/clear removes identity."
        );
      pending = new Pending(
        ticket,
        visible.path("expiresAt").asLong(),
        new Identity(id, origin, transport),
        visible
      );
      return visible.deepCopy();
    } catch (Exception error) {
      throw new IllegalArgumentException(
        "PKCS12 identity invalid,password incorrect,expired or unsupported. Nothing installed."
      );
    } finally {
      Arrays.fill(pass, '\0');
      Arrays.fill(bytes, (byte) 0);
    }
  }

  synchronized void install(String id, boolean approved) {
    Pending p = pending;
    pending = null;
    Json.require(
      p != null && p.id.equals(id) && p.expires > System.currentTimeMillis() && approved,
      "Client certificate review expired/declined/missing"
    );
    Json.require(
      identities.containsKey(p.identity.requestId) || identities.size() < 4,
      "At most4sessionclientidentities"
    );
    identities.put(p.identity.requestId, p.identity);
  }

  synchronized HttpClient transport(JsonNode r) {
    Json.require(
      Json.text(r, "protocol").equals("http") && Json.text(r, "proxyUrl").isBlank(),
      "Client certificate supports HTTP without proxy only"
    );
    Identity value = identities.get(Json.text(r, "id"));
    Json.require(
      value != null && value.origin.equals(origin(Json.text(r, "url"))),
      "No matching session client certificate for this request/exact origin. Install explicitly;no unauthenticated fallback."
    );
    return value.transport;
  }

  synchronized void remove(String id) {
    identities.remove(id);
    pending = null;
  }

  synchronized void decline() {
    pending = null;
    password = "";
  }

  synchronized void clear() {
    pending = null;
    password = "";
    identities.clear();
  }
}
