package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.net.*;
import java.net.http.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import javax.net.ssl.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class ClientCertificateTest {

  @TempDir
  Path temp;

  static Path fixture() throws Exception {
    Path dir = Files.createTempDirectory("intend-tls-test"),
      file = dir.resolve("identity.p12");
    Process p = new ProcessBuilder(
      Path.of(System.getProperty("java.home"), "bin", "keytool").toString(),
      "-genkeypair",
      "-alias",
      "fixture",
      "-dname",
      "CN=localhost",
      "-ext",
      "SAN=IP:127.0.0.1,DNS:localhost",
      "-keyalg",
      "RSA",
      "-validity",
      "30",
      "-keystore",
      file.toString(),
      "-storetype",
      "PKCS12",
      "-storepass",
      "fixture-password",
      "-keypass",
      "fixture-password"
    )
      .redirectErrorStream(true)
      .redirectOutput(dir.resolve("keytool.log").toFile())
      .start();
    assertEquals(0, p.waitFor());
    return file;
  }

  @Test
  void actualMutualTlsDefaultTrustRefusalAndExactBinding() throws Exception {
    byte[] bytes = Files.readAllBytes(fixture());
    char[] pass = "fixture-password".toCharArray();
    KeyStore ks = KeyStore.getInstance("PKCS12");
    ks.load(new java.io.ByteArrayInputStream(bytes), pass);
    TrustManagerFactory tm = TrustManagerFactory.getInstance(
      TrustManagerFactory.getDefaultAlgorithm()
    );
    tm.init(ks);
    SSLContext serverContext = ClientCertificate.context(bytes, pass, tm.getTrustManagers());
    var server = com.sun.net.httpserver.HttpsServer.create(
      new InetSocketAddress("127.0.0.1", 0),
      0
    );
    server.setHttpsConfigurator(
      new com.sun.net.httpserver.HttpsConfigurator(serverContext) {
        public void configure(com.sun.net.httpserver.HttpsParameters p) {
          SSLParameters params = serverContext.getDefaultSSLParameters();
          params.setNeedClientAuth(true);
          p.setSSLParameters(params);
        }
      }
    );
    var seen = new java.util.concurrent.atomic.AtomicInteger();
    server.createContext("/", x -> {
      try {
        assertTrue(
          ((com.sun.net.httpserver.HttpsExchange) x).getSSLSession().getPeerCertificates().length >
            0
        );
        seen.incrementAndGet();
        x.sendResponseHeaders(200, 2);
        x.getResponseBody().write("ok".getBytes());
      } finally {
        x.close();
      }
    });
    server.start();
    String url = "https://127.0.0.1:" + server.getAddress().getPort() + "/";
    try {
      var request = new RuntimeTest().req("/").put("url", url).put("useClientCertificate", true);
      var cert = new ClientCertificate();
      var args = Json.obj().put("data", Base64.getEncoder().encodeToString(bytes));
      args.set("request", request);
      var review = cert.prepare(args, "fixture-password");
      assertEquals(0, seen.get());
      assertFalse(review.toString().contains("fixture-password"));
      assertThrows(Exception.class, () -> cert.transport(request));
      cert.install(Json.text(review, "id"), true);
      assertThrows(Exception.class, () -> cert.install(Json.text(review, "id"), true));
      assertThrows(Exception.class, () ->
        cert
          .transport(request)
          .send(
            HttpRequest.newBuilder(URI.create(url)).build(),
            HttpResponse.BodyHandlers.ofString()
          )
      );
      assertEquals(0, seen.get());
      SSLContext clientContext = ClientCertificate.context(bytes, pass, tm.getTrustManagers());
      HttpClient trusted = HttpClient.newBuilder().sslContext(clientContext).build();
      assertEquals(
        "ok",
        trusted
          .send(
            HttpRequest.newBuilder(URI.create(url)).build(),
            HttpResponse.BodyHandlers.ofString()
          )
          .body()
      );
      assertEquals(1, seen.get());
      request.put("url", "https://127.0.0.1:1/");
      assertThrows(Exception.class, () -> cert.transport(request));
      request.put("url", url).put("id", "different");
      assertThrows(Exception.class, () -> cert.transport(request));
      cert.clear();
      request.put("id", "request");
      assertThrows(Exception.class, () -> cert.transport(request));
      assertThrows(Exception.class, () ->
        ClientCertificate.context(bytes, "wrong".toCharArray(), null)
      );
      assertThrows(Exception.class, () -> ClientCertificate.origin("http://localhost/"));
      assertThrows(Exception.class, () -> ClientCertificate.origin("https://{{HOST}}/"));
    } finally {
      server.stop(0);
    }
  }

  @Test
  void booleanProtocolValidation() {
    var r = new RuntimeTest()
      .req("/")
      .put("useClientCertificate", true)
      .put("protocol", "websocket");
    assertThrows(Exception.class, () -> Json.validateRequest(r));
    r.put("protocol", "http").put("useClientCertificate", "yes");
    assertThrows(Exception.class, () -> Json.validateRequest(r));
  }
}
