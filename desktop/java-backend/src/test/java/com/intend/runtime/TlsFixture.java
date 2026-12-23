package com.intend.runtime;

import java.net.*;
import java.nio.file.*;
import java.security.*;
import javax.net.ssl.*;

public class TlsFixture {

  public static void main(String[] args) throws Exception {
    Path out = Path.of(System.getenv("INTEND_TEST_OUTPUT"));
    byte[] bytes = Files.readAllBytes(out.resolve("fixture.p12"));
    char[] pass = "fixture-password".toCharArray();
    KeyStore ks = KeyStore.getInstance("PKCS12");
    ks.load(new java.io.ByteArrayInputStream(bytes), pass);
    TrustManagerFactory tm = TrustManagerFactory.getInstance(
      TrustManagerFactory.getDefaultAlgorithm()
    );
    tm.init(ks);
    var ctx = ClientCertificate.context(bytes, pass, tm.getTrustManagers());
    var server = com.sun.net.httpserver.HttpsServer.create(
      new InetSocketAddress("127.0.0.1", 4324),
      0
    );
    server.setHttpsConfigurator(
      new com.sun.net.httpserver.HttpsConfigurator(ctx) {
        public void configure(com.sun.net.httpserver.HttpsParameters p) {
          var params = ctx.getDefaultSSLParameters();
          params.setNeedClientAuth(true);
          p.setSSLParameters(params);
        }
      }
    );
    server.createContext("/", x -> {
      try {
        boolean cert =
          ((com.sun.net.httpserver.HttpsExchange) x).getSSLSession().getPeerCertificates().length >
          0;
        Files.writeString(out.resolve("tls-client-seen.txt"), String.valueOf(cert));
        byte[] body = "mutual-tls-ok".getBytes();
        x.sendResponseHeaders(200, body.length);
        x.getResponseBody().write(body);
      } finally {
        x.close();
      }
    });
    server.start();
    Thread.currentThread().join();
  }
}
