from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
import json, time, os, pathlib


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/typed-traffic":
            data = json.dumps(
                {
                    "posts": getattr(Handler, "typed_posts", 0),
                    "reads": getattr(Handler, "typed_reads", 0),
                    "header": getattr(Handler, "typed_header", False),
                }
            ).encode()
            self.send_response(200)
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path.startswith("/typed-orders/"):
            Handler.typed_reads = getattr(Handler, "typed_reads", 0) + 1
            data = json.dumps(
                {
                    "status": "ready" if Handler.typed_reads % 2 == 0 else "pending",
                    "total": 54,
                }
            ).encode()
            self.send_response(200 if self.path == "/typed-orders/ord42" else 400)
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path == "/benchmark-mixed":
            count = getattr(self.server, "mixed_count", 0) + 1
            self.server.mixed_count = count
            if count % 2 == 1:
                time.sleep(0.12)
            self.send_response(200 if count % 2 == 1 else 503)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"private":"PRIVATE_BENCHMARK_MIXED"}')
            return
        if self.path in ["/recursive-fixture", "/recursive-invalid"]:
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(
                b'{"name":"root","children":[{"name":"leaf"}]}'
                if self.path == "/recursive-fixture"
                else b'{"name":"root","children":[{"name":2}]}'
            )
            return
        if self.path == "/nullable-fixture":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b"null")
            return
        if self.path == "/direction-fixture":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"id":1,"name":"fixture"}')
            return
        if self.path == "/media-conflict":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"{}")
            return
        if self.path == "/hsts-fixture":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header(
                "Strict-Transport-Security",
                "max-age=0; includeSubDomains; preload; fixture-extension=PRIVATE_HSTS_MARKER",
            )
            self.end_headers()
            self.wfile.write(b'{"fixture":true}')
            return
        if self.path == "/policy-fixture":
            data = b"<html><body>Local policy fixture</body></html>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header(
                "Set-Cookie",
                "__Host-fixture=PRIVATE_POLICY_FIXTURE; SameSite=None; Domain=example.invalid",
            )
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path == "/json-compare":
            data = b'[{"lo":1,"hi":2},{"lo":3,"hi":2},{"lo":2,"hi":2}]'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path == "/xml-comment":
            data = b"<!--before--><root><!--one--><x><!--nested--></x><!--two--></root><!--after-->"
            self.send_response(200)
            self.send_header("Content-Type", "application/xml")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path == "/xml-query":
            data = b'<root><group><item id="a">A</item><item id="b">B</item></group><group><item id="a">C</item></group></root>'
            self.send_response(200)
            self.send_header("Content-Type", "application/xml")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path == "/tuple-fixture":
            data = b'["tuple",2]'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path == "/security-content":
            data = b'{"refresh_token":"PRIVATE_RESPONSE_FIXTURE","profile":{"ssn":"PRIVATE_RESPONSE_FIXTURE"}}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path == "/private-collection":
            output = pathlib.Path(os.environ["INTEND_TEST_OUTPUT"])
            f = output / "private-download-count.txt"
            f.write_text(str(int(f.read_text()) + 1 if f.exists() else 1))
            ok = (
                self.headers.get("Authorization") == "Bearer fixture-import-only"
                and self.headers.get("Cookie") is None
            )
            data = json.dumps(
                {
                    "openapi": "3.0.3",
                    "info": {"title": "Private URL fixture"},
                    "servers": [{"url": "https://example.invalid"}],
                    "paths": {
                        "/private": {"get": {"summary": "Private imported request"}}
                    },
                }
            ).encode()
            self.send_response(200 if ok else 401)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path == "/comparison-json":
            Handler.comparison_count = getattr(Handler, "comparison_count", 0) + 1
            data = json.dumps(
                {"id": 1, "gone": True, "private": "OLD_PRIVATE"}
                if Handler.comparison_count == 1
                else {"id": "new", "added": None, "private": "NEW_PRIVATE"}
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path.startswith("/projects?captured="):
            pathlib.Path(
                os.environ["INTEND_TEST_OUTPUT"] + "/capture-wire.txt"
            ).write_text(self.path)
        if self.path == "/slow-headers":
            time.sleep(1)
            self.send_response(200)
            self.end_headers()
            return
        if self.path == "/slow-body":
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"partial")
            self.wfile.flush()
            time.sleep(2)
            try:
                self.wfile.write(b"late")
            except BrokenPipeError:
                pass
            return
        if self.path.startswith("/extension-api/"):
            data = json.dumps(
                {
                    "extensionAuthenticated": self.headers.get("X-Custom-Auth")
                    == "Token fixture-private",
                    "tagExpanded": self.path.endswith(
                        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
                    ),
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path.startswith("/echo-query"):
            data = json.dumps({"path": self.path}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path.startswith("http://target.invalid/"):
            data = b'{"proxyFixture":true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/cookie":
            data = json.dumps(
                {
                    "cookiePresent": self.headers.get("Cookie")
                    == "sid=fixture-private-cookie"
                }
            ).encode()
            self.send_response(200)
            self.send_header(
                "Set-Cookie",
                "sid=fixture-private-cookie; Path=/; HttpOnly; Max-Age=3600",
            )
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/digest":
            if not self.headers.get("Authorization", "").startswith("Digest "):
                self.send_response(401)
                self.send_header(
                    "WWW-Authenticate",
                    'Digest realm="fixture", nonce="fixture-nonce", algorithm=SHA-256, qop="auth"',
                )
                self.end_headers()
                return
            data = b'{"digestPresent":true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/aws":
            auth = self.headers.get("Authorization", "")
            data = json.dumps(
                {
                    "signed": auth.startswith(
                        "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/"
                    )
                    and "host;x-amz-date;x-amz-security-token" in auth,
                    "tokenPresent": self.headers.get("X-Amz-Security-Token")
                    == "fixture-session",
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/insomnia-env-check":
            data = json.dumps(
                {"headerTwo": self.headers.get("X-Count") == "2"}
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/postman-auth-check":
            expected = {"Bearer fixture-bearer", "Basic dXNlcjpmaXh0dXJlLWJhc2lj"}
            ok = (
                self.headers.get("Authorization", "") in expected
                or self.headers.get("X-Custom-Credential") == "fixture-custom-key"
            )
            data = json.dumps({"importedAuthVerified": ok}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/bearer-auth":
            data = json.dumps(
                {
                    "credentialPresent": self.headers.get("Authorization", "")
                    == "Bearer fixture-imported-token"
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/custom-auth":
            data = json.dumps(
                {
                    "credentialPresent": self.headers.get("X-Custom-Credential")
                    == "fixture-custom-key"
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/header-contract":
            data = b"{}"
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("X-Numbers", "1, 2, 3")
            self.send_header("X-Pairs", "first=1,enabled=true")
            self.send_header("X-Nested", "private-nested")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/special-keys":
            data = json.dumps(
                {"": 1, "a]b": 2, "a'b": 3, "line\n": 4, "雪": 5, "a\\b": 6}
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/image-base64":
            data = b"iVBORw0KGgoAAAANSUhEUgAAAUAAAACWCAIAAAAg4sZ7AAAGd0lEQVR4nO3YXUiTewDH8f90bdTshRi7qAgqBKGLqJsIezGCKAdaUIMsLIuiN5ZFociCspuMEKUDBo20spCNxtaYF92EqL1B1kX2cqE3RXXh1ZBqa9NzscPwdDIOni37Hb6fq2fPs+f//PfI1/+zWZxOpwGgqWC6JwBg6ggYEEbAgDACBoQRMCCMgAFhBAwII2BAGAEDwggYEEbAgDACBoQRMCCMgAFhBAwII2BAGAEDwggYEEbAgDACBoQRMCCMgAFhBAwIs+ZqoOMjRbka6hf7wzk63VMApogVGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwP9bxcXFXq93zpw50z0R5BEB58bQ0FAOT3/37l0kEgmHw7FYbOXKlcaY9+/fh8Phf76/urr6/v373d3dXV1dCxYsmDjIjRs3vnz5snTp0pqamh9e9MSJE/9lzvgdEPDvKJlMVlZWbtu27fTp05cuXTLGJBIJq9VaWlo68W1lZWVut9vtdpeXlz98+LClpWXiUZfLde3atRcvXrS3t//wKl6vN2+fAL8IAeeFy+Xq6uqKRqNdXV0ul2v+/PkdHR2RSCQYDDqdzpKSklgs1tvbe/jw4Z+P8/r168WLF2e2m5qa6urqJh49evToxYsXv337Zoy5fv36169fCwsLM4dqamqKiooikYjD4cgs1x0dHeXl5caY5uZmj8dTV1fncDiCwaD5+/qf3R4aGrpy5crBgwfnzZvX1tZ29+7daDS6atWqnNwf5Ip1uifw/9TY2BgKhQKBgMfjOX/+fDqdvnfvXigU2rVrVybCCxcuvH37tre39+rVqz8ZZ/369S9fvsxs9/b2njlzZu3atX19fZk9JSUlg4ODme3R0dHq6ursie3t7T6fr7KyMrunoaHh9u3bHz9+XLhwYSAQMMYcOnRo586dk13abreHQqEHDx60tLT4/f5nz54tWrSos7OzrKxsavcE+UDAeVFaWpp5QA2Hw2fPnh0fHz916pQxJhAIxGKxsbGx7du3b968efbs2T883WazRSIRi8USj8dra2uz+5uamurr67MBW61//fmOHDmyZcsWl8u1Zs2ayab04cOHQCBw69atzDo8mYKCvx7K0ul0T0+PMWbjxo1LlizJ7Jw1a1ZhYWE6nf5XdwH5R8B5YbFYJr7MPtmm0+l4PB4IBKLRqN/vn+znpcx34H/u7+/vT6fT69aty7wcHh5evnz58+fP29ra7ty5k12NJ+NwOFKplMPh+G5/Ntq5c+fabLbMdiqVGhsbM8ZYrVaPx5NIJAoKClavXk29vxW+A+dFX19fRUWFMaaioqK/v39gYGDr1q3GmD179vh8vhUrVkQiEbvdnq3l35v4TfjmzZv19fUzZswwxuzfv//naS1btmzDhg1VVVVNTU2Z/y8FBQWZdOPxeElJiTFmx44d4+Pj35349OlTt9ttjNm0adPExwH8DliBc8Nms8Viscz2kydPzp0719raunfv3s+fP3u93pkzZ7a2th44cCAejx87diyVSnV3dw8ODsbjcZvNlkwmh4eHa2trv/sZ+YcePXqUTCbtdrsxJhgMFhcX9/T0fPr0KRgMplKpn5x4+fLlxsbGV69evXnzZvfu3Z2dnY8fP+7s7KyqqmpoaPD7/SMjIwMDA4lE4rsTfT5fc3Pzvn37UqnUyZMnp3iDkB8Wp9OZk4GOjxTlZJxf7w/n6HRPAZgiHqEBYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCCNgQBgBA8IIGBBGwIAwAgaEETAgjIABYQQMCLM4nc7pngOAKWIFBoQRMCCMgAFhBAwII2BAGAEDwggYEEbAgDACBoQRMCCMgAFhBAwII2BAGAEDwggYEEbAgDACBoQRMCCMgAFhBAwII2BAGAEDwggYEPYnqSLBRea348IAAAAASUVORK5CYII="
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/collection":
            data = json.dumps(
                {
                    "openapi": "3.0.3",
                    "info": {"title": "URL import fixture"},
                    "servers": [{"url": "https://example.invalid"}],
                    "paths": {"/test": {"get": {"summary": "URL imported request"}}},
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/events":
            data = (
                'event: project\ndata: {"id":"prj_001","status":"ready"}\n\n'.encode()
            )
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        data = json.dumps(
            {
                "data": [
                    {
                        "id": "prj_001",
                        "name": "INTEND Workspace",
                        "status": "active",
                        "requests": 24,
                    },
                    {
                        "id": "prj_002",
                        "name": "Payments Sandbox",
                        "status": "development",
                        "requests": 12,
                    },
                ],
                "meta": {"total": 2, "source": "local fixture"},
            }
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("X-Request-Id", "fixture-001")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path in ["/typed-login", "/typed-orders"]:
            self.rfile.read(int(self.headers.get("Content-Length", "0")))
            Handler.typed_posts = getattr(Handler, "typed_posts", 0) + 1
            if self.path == "/typed-orders":
                Handler.typed_header = (
                    self.headers.get("Authorization") == "Bearer fixture-private-token"
                )
            data = json.dumps(
                {"token": "fixture-private-token"}
                if self.path == "/typed-login"
                else {"id": "ord42"}
            ).encode()
            self.send_response(200)
            self.end_headers()
            self.wfile.write(data)
            return

        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        if self.path == "/imported-form":
            from urllib.parse import parse_qsl

            output = pathlib.Path(os.environ["INTEND_TEST_OUTPUT"])
            (output / "imported-form-wire.json").write_text(
                json.dumps(
                    {
                        "type": self.headers.get("Content-Type"),
                        "body": body.decode(),
                        "authorization": self.headers.get("Authorization"),
                    }
                )
            )
            data = b'{"formReceived":true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/digest-post":
            if not self.headers.get("Authorization", "").startswith("Digest "):
                self.send_response(401)
                self.send_header(
                    "WWW-Authenticate",
                    'Digest realm="fixture", nonce="fixed", algorithm=MD5-sess, qop="auth"',
                )
                self.end_headers()
                return
            data = json.dumps(
                {
                    "bodyReplayed": body == b"fixture-body",
                    "sessionAlgorithm": "algorithm=MD5-SESS"
                    in self.headers.get("Authorization", ""),
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/pkce-token":
            from urllib.parse import parse_qs
            import hashlib, base64

            fields = parse_qs(body.decode())
            verifier = fields.get("code_verifier", [""])[0]
            challenge = (
                base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
                .decode()
                .rstrip("=")
            )
            output = pathlib.Path(os.environ["INTEND_TEST_OUTPUT"])
            (output / "pkce-exchange.json").write_text(
                json.dumps(
                    {
                        "challenge": challenge,
                        "grant": fields.get("grant_type"),
                        "code": fields.get("code"),
                        "client": fields.get("client_id"),
                        "redirect": fields.get("redirect_uri"),
                        "hasSecret": "client_secret" in fields,
                    }
                )
            )
            data = json.dumps(
                {
                    "access_token": "fixture-pkce-bearer",
                    "token_type": "Bearer",
                    "refresh_token": "fixture-pkce-refresh",
                    "expires_in": 3600,
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/device-auth":
            data = json.dumps(
                {
                    "device_code": "fixture-device-hidden",
                    "user_code": "TEST-CODE",
                    "verification_uri": "http://localhost/verify-device",
                    "expires_in": 600,
                    "interval": 1,
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/device-token":
            data = json.dumps(
                {
                    "access_token": "fixture-device-bearer",
                    "token_type": "Bearer",
                    "expires_in": 3600,
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/mcp-slow":
            import time

            pathlib.Path(
                os.environ["INTEND_TEST_OUTPUT"] + "/mcp-slow-wire.txt"
            ).write_text("received")
            time.sleep(3)
            self.send_response(204)
            self.end_headers()
            return
        if self.path in ("/mcp-session", "/mcp-stream"):
            request = json.loads(body)
            method = request["method"]
            pathlib.Path(
                os.environ["INTEND_TEST_OUTPUT"] + "/mcp-session-wire.json"
            ).write_text(
                json.dumps(
                    {"request": request, "sid": self.headers.get("Mcp-Session-Id")}
                )
            )
            if method == "notifications/initialized":
                self.send_response(202)
                self.end_headers()
                return
            result = (
                {
                    "protocolVersion": "2025-03-26",
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "fixture", "version": "1"},
                }
                if method == "initialize"
                else {
                    "tools": [
                        {
                            "name": "session-fixture",
                            "description": "Read fixture project information. Untrusted documentation only.",
                            "inputSchema": {
                                "type": "object",
                                "properties": {"projectId": {"type": "string"}},
                                "required": ["projectId"],
                                "additionalProperties": False,
                            },
                        }
                    ]
                }
            )
            if method == "tools/call":
                result = {
                    "content": [
                        {
                            "type": "text",
                            "text": "Fixture project alpha is active;untrusted <script>literal</script>",
                        }
                    ]
                }
            data = json.dumps(
                {"jsonrpc": "2.0", "id": request["id"], "result": result}
            ).encode()
            if self.path == "/mcp-stream":
                data = (
                    b': keepalive\n\ndata: {"jsonrpc":"2.0","method":"notifications/message","params":{"text":"untrusted <script>literal</script>"}}\n\n'
                    + b"data: "
                    + data
                    + b"\n\n"
                )
            self.send_response(200)
            self.send_header(
                "Content-Type",
                (
                    "text/event-stream"
                    if self.path == "/mcp-stream"
                    else "application/json"
                ),
            )
            if method == "initialize":
                self.send_header("Mcp-Session-Id", "fixture-session")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/mcp":
            request = json.loads(body)
            if request["method"].startswith(("resources/", "prompts/")):
                pathlib.Path(
                    os.environ["INTEND_TEST_OUTPUT"] + "/mcp-resource-wire.json"
                ).write_text(json.dumps(request))
                result = (
                    {
                        "resources": [
                            {"uri": "file:///fixture/private.txt", "name": "fixture"}
                        ],
                        "nextCursor": "fixture-next",
                    }
                    if request["method"] == "resources/list"
                    else (
                        {
                            "resourceTemplates": [
                                {
                                    "uriTemplate": "fixture:///{name}",
                                    "name": "fixture-template",
                                }
                            ]
                        }
                        if request["method"] == "resources/templates/list"
                        else {
                            "contents": [
                                {
                                    "uri": request["params"].get("uri", ""),
                                    "mimeType": "text/plain",
                                    "text": "Untrusted fixture <script>literal</script>",
                                }
                            ]
                        }
                    )
                )
                if request["method"] == "prompts/list":
                    result = {
                        "prompts": [
                            {
                                "name": "fixture-review",
                                "arguments": [{"name": "code", "required": True}],
                            }
                        ],
                        "nextCursor": "prompt-next",
                    }
                if request["method"] == "prompts/get":
                    result = {
                        "messages": [
                            {
                                "role": "assistant",
                                "content": {
                                    "type": "text",
                                    "text": "Untrusted fixture <script>literal</script>",
                                },
                            }
                        ]
                    }
                data = json.dumps(
                    {"jsonrpc": "2.0", "id": request["id"], "result": result}
                ).encode()
            if self.path == "/mcp-stream":
                data = (
                    b': keepalive\n\ndata: {"jsonrpc":"2.0","method":"notifications/message","params":{"text":"untrusted <script>literal</script>"}}\n\n'
                    + b"data: "
                    + data
                    + b"\n\n"
                )
            self.send_response(200)
            self.send_header(
                "Content-Type",
                (
                    "text/event-stream"
                    if self.path == "/mcp-stream"
                    else "application/json"
                ),
            )
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
            data = json.dumps(
                {
                    "jsonrpc": "2.0",
                    "id": request["id"],
                    "result": (
                        {
                            "tools": [
                                {
                                    "name": "fixture-read",
                                    "inputSchema": {"type": "object"},
                                }
                            ]
                        }
                        if request["method"] == "tools/list"
                        else {
                            "content": [
                                {
                                    "type": "text",
                                    "text": "fixture-tool-result <script>literal</script>",
                                }
                            ]
                        }
                    ),
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path.startswith("/echo-data"):
            data = json.dumps(
                {
                    "body": body.decode(),
                    "type": self.headers.get("Content-Type"),
                    "accept": self.headers.get("Accept"),
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/token":
            data = json.dumps(
                {
                    "access_token": "fixture-oauth-bearer",
                    "token_type": "Bearer",
                    "expires_in": 3600,
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/oauth-token":
            data = json.dumps(
                {
                    "access_token": "fixture-access",
                    "refresh_token": (
                        "fixture-refresh-rotated"
                        if b"grant_type=refresh_token" in body
                        else "fixture-refresh"
                    ),
                    "token_type": "Bearer",
                    "expires_in": 3600,
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if self.path == "/v1/chat/completions":
            request = json.loads(body)
            pathlib.Path(
                os.environ["INTEND_TEST_OUTPUT"] + "/ai-request-wire.json"
            ).write_text(json.dumps(request))
            messages = request.get("messages", [])
            has_tool = any(m.get("role") == "tool" for m in messages)
            if request.get("stream"):
                import time

                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.end_headers()
                chunks = [
                    {
                        "choices": [
                            {
                                "delta": {"content": "Fixture streaming 雪"},
                                "finish_reason": None,
                            }
                        ]
                    },
                    {"choices": [{"delta": {}, "finish_reason": "stop"}]},
                ]
                if request.get("tools") and not has_tool:
                    chunks = [
                        {
                            "choices": [
                                {
                                    "delta": {"content": "Inspecting local fixture"},
                                    "finish_reason": None,
                                }
                            ]
                        },
                        {
                            "choices": [
                                {
                                    "delta": {
                                        "tool_calls": [
                                            {
                                                "index": 0,
                                                "id": "stream-inspect",
                                                "type": "function",
                                                "function": {
                                                    "name": "inspect_",
                                                    "arguments": "{",
                                                },
                                            }
                                        ]
                                    },
                                    "finish_reason": None,
                                }
                            ]
                        },
                        {
                            "choices": [
                                {
                                    "delta": {
                                        "tool_calls": [
                                            {
                                                "index": 0,
                                                "function": {
                                                    "name": "request",
                                                    "arguments": "}",
                                                },
                                            }
                                        ]
                                    },
                                    "finish_reason": None,
                                }
                            ]
                        },
                        {"choices": [{"delta": {}, "finish_reason": "tool_calls"}]},
                    ]
                if request.get("model") == "fixture-python-agent" and not has_tool:
                    chunks = [
                        {
                            "choices": [
                                {
                                    "delta": {"content": "Inspecting reviewed source"},
                                    "finish_reason": None,
                                }
                            ]
                        },
                        {
                            "choices": [
                                {
                                    "delta": {
                                        "tool_calls": [
                                            {
                                                "index": 0,
                                                "id": "py-stream",
                                                "type": "function",
                                                "function": {
                                                    "name": "analyze_",
                                                    "arguments": "{",
                                                },
                                            }
                                        ]
                                    },
                                    "finish_reason": None,
                                }
                            ]
                        },
                        {
                            "choices": [
                                {
                                    "delta": {
                                        "tool_calls": [
                                            {
                                                "index": 0,
                                                "function": {
                                                    "name": "source",
                                                    "arguments": "}",
                                                },
                                            }
                                        ]
                                    },
                                    "finish_reason": None,
                                }
                            ]
                        },
                        {"choices": [{"delta": {}, "finish_reason": "tool_calls"}]},
                    ]
                for chunk in chunks:
                    self.wfile.write(("data: " + json.dumps(chunk) + "\n\n").encode())
                    self.wfile.flush()
                    time.sleep(0.6)
                self.wfile.write(b"data: [DONE]\n\n")
                self.wfile.flush()
                return
            message = (
                {
                    "role": "assistant",
                    "content": "Fixture-only: inspected the request. No real model was used.",
                }
                if has_tool or request.get("model") == "fixture-workbench"
                else {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [
                        {
                            "id": "fixture-inspect",
                            "type": "function",
                            "function": {"name": "inspect_request", "arguments": "{}"},
                        },
                        {
                            "id": "fixture-patch",
                            "type": "function",
                            "function": {
                                "name": "propose_request_patch",
                                "arguments": json.dumps(
                                    {
                                        "notes": "Fixture reviewed note. No request was executed."
                                    }
                                ),
                            },
                        },
                    ],
                }
            )
            if request.get("model") == "fixture-ai-docs":
                message = (
                    {
                        "role": "assistant",
                        "content": "Fixture documentation prepared. No request or test was executed.",
                    }
                    if has_tool
                    else {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": "docs1",
                                "type": "function",
                                "function": {
                                    "name": "propose_request_patch",
                                    "arguments": json.dumps(
                                        {
                                            "notes": "Purpose: list projects. Inputs: verify environment and credentials. Response: unknown without an approved response. No request or test was executed. Fixture documentation only."
                                        }
                                    ),
                                },
                            }
                        ],
                    }
                )
            if request.get("model") == "fixture-ai-comparison":
                message = (
                    {
                        "role": "assistant",
                        "content": "Fixture comparison answer. Observed changes only,no compatibility guarantee.",
                    }
                    if has_tool
                    else {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": "comparison1",
                                "type": "function",
                                "function": {
                                    "name": "inspect_comparison",
                                    "arguments": "{}",
                                },
                            }
                        ],
                    }
                )
            if request.get("model") in ("fixture-ai-tests", "fixture-ai-draft"):
                draft = request.get("model") == "fixture-ai-draft"
                name = "propose_request_draft" if draft else "propose_assertions"
                arguments = (
                    {
                        "name": "Generated fixture request",
                        "method": "POST",
                        "url": "http://127.0.0.1:4320/projects",
                        "body": '{"name":"reviewed fixture"}',
                        "notes": "Fixture only. Review before sending.",
                    }
                    if draft
                    else {
                        "assertions": [
                            {
                                "target": "status",
                                "operator": "equals",
                                "expected": "200",
                            },
                            {
                                "target": "/data/0/id",
                                "operator": "exists",
                                "expected": "",
                            },
                        ]
                    }
                )
                message = (
                    {
                        "role": "assistant",
                        "content": "Fixture reviewed draft. No real model.",
                    }
                    if has_tool
                    else {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": "draft1",
                                "type": "function",
                                "function": {
                                    "name": name,
                                    "arguments": json.dumps(arguments),
                                },
                            }
                        ],
                    }
                )
            if request.get("model") == "fixture-python-project":
                message = (
                    {
                        "role": "assistant",
                        "content": "Fixture Python project investigation ready. Mixed Java/Python static evidence only;no real model or API execution.",
                    }
                    if has_tool
                    else {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": "project-inspect",
                                "type": "function",
                                "function": {
                                    "name": "inspect_project",
                                    "arguments": "{}",
                                },
                            }
                        ],
                    }
                )
            if request.get("model") == "fixture-python-agent":
                message = (
                    {
                        "role": "assistant",
                        "content": "Fixture Python agent answer: the reviewed snippet exposes one literal GET /items route. Local Python layer orchestrated this chat; no real model was used.",
                    }
                    if has_tool
                    else {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": "py-analyze",
                                "type": "function",
                                "function": {
                                    "name": "analyze_source",
                                    "arguments": "{}",
                                },
                            }
                        ],
                    }
                )
            if request.get("model") == "fixture-mcp-model-tool":
                message = (
                    {
                        "role": "assistant",
                        "content": "Fixture MCP model tool answer: project alpha is active. No API request executed.",
                    }
                    if has_tool
                    else {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": "mcp-model-call",
                                "type": "function",
                                "function": {
                                    "name": "mcp_selected_tool",
                                    "arguments": '{"projectId":"alpha"}',
                                },
                            }
                        ],
                    }
                )
            if request.get("model") == "fixture-mcp-investigation":
                snippets = [
                    m.get("content", "")
                    for m in messages
                    if m.get("role") == "user"
                    and "USER-REVIEWED MCP RESULT SNIPPET" in m.get("content", "")
                ]
                message = {
                    "role": "assistant",
                    "content": (
                        "Fixture-only MCP analysis: project alpha is active. No API request was run by the model."
                        if snippets and "project alpha is active" in snippets[0]
                        else "Missing reviewed MCP context"
                    ),
                }
            if request.get("model") == "fixture-python-tool" and not has_tool:
                message = {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [
                        {
                            "id": "python-inspect",
                            "type": "function",
                            "function": {
                                "name": "python_inspect_api",
                                "arguments": "{}",
                            },
                        }
                    ],
                }
            if request.get("response_format", {}).get("type") == "json_object":
                message = {
                    "role": "assistant",
                    "content": (
                        "not JSON"
                        if request.get("model") == "fixture-invalid-json"
                        else '{"fixture":true,"private":"not-in-diagnostic"}'
                    ),
                }
            data = json.dumps({"choices": [{"message": message}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        data = json.dumps(
            {
                "data": {"projects": []},
                "errors": [
                    {
                        "message": "PRIVATE_GRAPHQL_ERROR",
                        "locations": [{"line": 0, "column": 1}],
                        "path": ["PRIVATE_GRAPHQL_FIELD", False],
                        "extensions": [],
                    }
                ],
            }
            if self.path == "/graphql-error-shape"
            else (
                {
                    "data": {
                        "projects": [
                            {
                                "__typename": "Project",
                                "id": "prj_001",
                                "name": "INTEND Workspace",
                            }
                        ]
                    }
                }
                if self.path == "/graphql-abstract"
                else (
                    {
                        "data": {
                            "projects": [{"id": "prj_001", "name": "INTEND Workspace"}]
                        }
                    }
                    if self.path == "/graphql"
                    else {"id": "prj_new", "received": json.loads(body or "{}")}
                )
            )
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


import socket, threading, struct


def mqtt_fixture():
    server = socket.socket()
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind(("127.0.0.1", 4321))
    server.listen()

    def packet(c):
        first = c.recv(1)[0]
        n = 0
        m = 1
        while True:
            d = c.recv(1)[0]
            n += (d & 127) * m
            m *= 128
            if not d & 128:
                break
        body = b""
        while len(body) < n:
            body += c.recv(n - len(body))
        return first, body

    while True:
        c, _ = server.accept()
        try:
            a, b = packet(c)
            if a != 16:
                raise ValueError("CONNECT expected")
            flags = b[7]
            if flags & 128:
                at = 10
                size = int.from_bytes(b[at : at + 2], "big")
                at += 2 + size
                size = int.from_bytes(b[at : at + 2], "big")
                at += 2
                username = b[at : at + size].decode()
                at += size
                size = int.from_bytes(b[at : at + 2], "big")
                at += 2
                password = b[at : at + size].decode()
                pathlib.Path(
                    os.environ["INTEND_TEST_OUTPUT"] + "/mqtt-auth-wire.json"
                ).write_text(
                    json.dumps(
                        {
                            "username": username,
                            "passwordPresent": password == "fixture-broker-secret",
                        }
                    )
                )
            c.sendall(bytes([32, 2, 0, 0]))
            a, b = packet(c)
            if a == 130:
                identifier = b[:2]
                size = int.from_bytes(b[2:4], "big")
                topic = b[4 : 4 + size].decode()
                qos = b[-1]
                assert qos in [0, 1]
                pathlib.Path(
                    os.environ["INTEND_TEST_OUTPUT"] + "/mqtt-sub-received.txt"
                ).write_text(topic)
                c.sendall(bytes([144, 3]) + identifier + bytes([qos]))
                payload = b"fixture-private-sub-message"
                packetbody = (
                    len(topic.encode()).to_bytes(2, "big")
                    + topic.encode()
                    + (bytes([0, 7]) if qos else b"")
                    + payload
                )
                assert len(packetbody) < 128
                c.sendall(bytes([51 if qos else 49, len(packetbody)]) + packetbody)
                if qos:
                    acktype, ackbody = packet(c)
                    assert acktype == 64 and ackbody == bytes([0, 7])
                    pathlib.Path(
                        os.environ["INTEND_TEST_OUTPUT"] + "/mqtt-sub-puback.txt"
                    ).write_text("matched-7")
                packet(c)
                continue
            if a not in [48, 50]:
                raise ValueError("QoS0/1 expected")
            size = int.from_bytes(b[:2], "big")
            topic = b[2 : 2 + size].decode()
            offset = 2 + size
            identifier = b[offset : offset + 2] if a == 50 else b""
            payload = b[offset + (2 if a == 50 else 0) :].decode()
            open(
                __import__("os").environ["INTEND_TEST_OUTPUT"] + "/mqtt-received.json",
                "w",
            ).write(
                json.dumps(
                    {"topic": topic, "payload": payload, "qos": 1 if a == 50 else 0}
                )
            )
            if a == 50:
                c.sendall(bytes([64, 2]) + identifier)
            packet(c)
        finally:
            c.close()


def socketio_fixture():
    import base64, hashlib

    server = socket.socket()
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind(("127.0.0.1", 4323))
    server.listen()

    def send(c, text):
        b = text.encode()
        c.sendall(bytes([129, len(b)]) + b)

    def read(c):
        def exact(n):
            b = b""
            while len(b) < n:
                chunk = c.recv(n - len(b))
                if not chunk:
                    raise EOFError()
                b += chunk
            return b

        a, b = exact(2)
        n = b & 127
        if n == 126:
            n = int.from_bytes(exact(2), "big")
        key = exact(4)
        data = exact(n)
        return bytes(v ^ key[i % 4] for i, v in enumerate(data)).decode()

    while True:
        c, _ = server.accept()
        try:
            c.settimeout(5)
            headers = b""
            while not headers.endswith(b"\r\n\r\n"):
                headers += c.recv(1)
            key = next(
                line.split(":", 1)[1].strip()
                for line in headers.decode().split("\r\n")
                if line.lower().startswith("sec-websocket-key:")
            )
            accept = base64.b64encode(
                hashlib.sha1(
                    (key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()
                ).digest()
            ).decode()
            c.sendall(
                (
                    "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
                    + accept
                    + "\r\n\r\n"
                ).encode()
            )
            send(
                c,
                '0{"sid":"fixture","upgrades":[],"pingInterval":25000,"pingTimeout":20000}',
            )
            connect = read(c)
            assert connect in ["40", "40/admin,"]
            prefix = "/admin," if connect == "40/admin," else ""
            send(c, "40" + prefix + '{"sid":"namespace"}')
            event = read(c)
            open(
                __import__("os").environ["INTEND_TEST_OUTPUT"]
                + "/socketio-received.txt",
                "w",
            ).write(event)
            if event.startswith("42" + prefix + "1["):
                send(c, "43" + prefix + '1["fixture-ack-雪"]')
            assert read(c) == "41" + prefix
        finally:
            c.close()


threading.Thread(target=socketio_fixture, daemon=True).start()
threading.Thread(target=mqtt_fixture, daemon=True).start()
ThreadingHTTPServer(("127.0.0.1", 4320), Handler).serve_forever()
