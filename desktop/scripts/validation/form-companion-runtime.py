"""Execute generated form companion against disposable loopback,never an external service."""

import sys, subprocess, os, tempfile, pathlib, threading, http.server, json, urllib.parse, email, email.policy

source = pathlib.Path(sys.argv[1]).read_text()
calls = []


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        calls.append(
            (
                self.rfile.read(int(self.headers.get("Content-Length", "0"))),
                self.headers.get("Content-Type"),
            )
        )
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"PRIVATE_RESPONSE")


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    with tempfile.TemporaryDirectory() as directory:
        root = pathlib.Path(directory)
        script = root / "repro.py"
        script.write_text(source)
        form = root / "fields.json"
        form.write_text(
            json.dumps(
                [
                    {"key": "tag", "value": "one"},
                    {"key": "tag", "value": "東京 +&"},
                    {"key": "disabled", "value": "PRIVATE_DISABLED", "enabled": False},
                ]
            )
        )
        env = {
            **os.environ,
            "REPRO_URL": f"http://127.0.0.1:{server.server_port}/form",
            "REPRO_FORM_FILE": str(form),
        }
        env.pop("REPRO_BODY_FILE", None)
        dry = subprocess.run(
            [sys.executable, str(script)],
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        assert not calls
        for mode in ["urlencoded", "multipart"]:
            config = {
                "bodyMode": mode,
                "method": "POST",
                "bodyRequired": False,
                "headers": [],
            }
            lines = source.splitlines()
            script.write_text(
                "\n".join(
                    (
                        ("CONFIG = json.loads(" + repr(json.dumps(config)) + ")")
                        if line.startswith("CONFIG = ")
                        else line
                    )
                    for line in lines
                )
                + "\n"
            )
            answer = subprocess.run(
                [sys.executable, str(script), "--send"],
                env=env,
                capture_output=True,
                text=True,
                check=True,
            )
            assert (
                json.loads(answer.stdout)["status"] == 200
                and "PRIVATE" not in answer.stdout + answer.stderr
            )
            body, kind = calls[-1]
            if mode == "urlencoded":
                assert urllib.parse.parse_qsl(body.decode()) == [
                    ("tag", "one"),
                    ("tag", "東京 +&"),
                ]
            else:
                message = email.message_from_bytes(
                    ("Content-Type: " + kind + "\r\nMIME-Version: 1.0\r\n\r\n").encode()
                    + body,
                    policy=email.policy.default,
                )
                assert [
                    (
                        p.get_param("name", header="content-disposition"),
                        p.get_content().rstrip("\r\n"),
                    )
                    for p in message.iter_parts()
                ] == [("tag", "one"), ("tag", "東京 +&")]
        before = len(calls)
        for invalid in [
            [{"key": "x", "value": "{{UNRESOLVED}}"}],
            [{"key": "x", "value": "v", "type": "file"}],
            [{"key": "x\r\nInjected", "value": "v"}],
            [{"key": "x", "value": "v", "enabled": "false"}],
        ]:
            form.write_text(json.dumps(invalid))
            answer = subprocess.run(
                [sys.executable, str(script), "--send"],
                env=env,
                capture_output=True,
                text=True,
            )
            assert answer.returncode == 1 and len(calls) == before
        print(
            json.dumps(
                {
                    "dryNoTraffic": True,
                    "urlencodedExactRows": True,
                    "multipartParsedOrderedUnicode": True,
                    "disabledExcluded": True,
                    "privateOutputExcluded": True,
                    "invalidNoTraffic": True,
                }
            )
        )
finally:
    server.shutdown()
    server.server_close()
