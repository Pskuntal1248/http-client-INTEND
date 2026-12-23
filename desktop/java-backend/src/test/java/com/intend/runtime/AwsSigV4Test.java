package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import java.net.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;

class AwsSigV4Test {

  @Test
  void knownIAMSignatureAndRefusal() throws Exception {
    Map<String, String> h = new LinkedHashMap<>();
    h.put("content-type", "application/x-www-form-urlencoded; charset=utf-8");
    AwsSigV4.sign(
      URI.create("https://iam.amazonaws.com/?Action=ListUsers&Version=2010-05-08"),
      "GET",
      new byte[0],
      h,
      "AKIDEXAMPLE",
      "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
      "us-east-1",
      "iam",
      "",
      Instant.parse("2015-08-30T12:36:00Z")
    );
    assertTrue(
      h
        .get("authorization")
        .endsWith("Signature=5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7")
    );
    for (String path : List.of("/a%20b", "/a//b", "/a/../b", "/?q=a+b", "/?X-Amz-Signature=x"))
      assertThrows(Exception.class, () ->
        AwsSigV4.sign(
          URI.create("http://localhost" + path),
          "GET",
          new byte[0],
          new HashMap<>(),
          "AKIDEXAMPLE",
          "fixture-secret",
          "us-east-1",
          "iam",
          "",
          Instant.now()
        )
      );
    assertEquals("a%20%2B%E9%9B%AA", AwsSigV4.encoded("a +雪"));
  }
}
