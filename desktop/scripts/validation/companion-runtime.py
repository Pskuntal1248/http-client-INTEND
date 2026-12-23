"""Test generated companion only against a disposable loopback HTTP server."""

import sys, subprocess, os, tempfile, pathlib, threading, http.server, json

source = pathlib.Path(sys.argv[1]).read_text()
calls = []


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        calls.append((self.path, None, self.headers.get("X-Fixture")))
        if self.path == "/redirect":
            self.send_response(302)
            self.send_header("Location", "/unexpected")
            self.end_headers()
            return
        self.send_response(500)
        self.end_headers()
        self.wfile.write(b"PRIVATE_RESPONSE")

    def do_POST(self):
        calls.append(
            (
                self.path,
                self.rfile.read(int(self.headers.get("Content-Length", "0"))),
                self.headers.get("X-Fixture"),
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
        env = {
            **os.environ,
            "REPRO_URL": f"http://127.0.0.1:{server.server_port}/redirect",
        }
        dry = subprocess.run(
            [sys.executable, str(script)],
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        assert not calls
        redirect = subprocess.run(
            [sys.executable, str(script), "--send"],
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        assert json.loads(redirect.stdout)["status"] == 302
        assert len(calls) == 1 and calls[0][0] == "/redirect"
        config = {
            "method": "POST",
            "bodyRequired": True,
            "headers": [{"name": "X-Fixture", "env": "REPRO_HEADER_1"}],
        }
        lines = source.splitlines()
        lines = [
            (
                ("CONFIG = json.loads(" + repr(json.dumps(config)) + ")")
                if line.startswith("CONFIG = ")
                else line
            )
            for line in lines
        ]
        script.write_text("\n".join(lines) + "\n")
        env["REPRO_URL"] = f"http://127.0.0.1:{server.server_port}/post"
        missing = subprocess.run(
            [sys.executable, str(script), "--send"],
            env=env,
            capture_output=True,
            text=True,
        )
        assert missing.returncode == 1 and len(calls) == 1
        body = root / "body"
        body.write_bytes(b"PRIVATE_BODY")
        env.update(REPRO_HEADER_1="PRIVATE_HEADER", REPRO_BODY_FILE=str(body))
        response = subprocess.run(
            [sys.executable, str(script), "--send"],
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        assert json.loads(response.stdout)["status"] == 200
        assert calls[-1][1:] == (b"PRIVATE_BODY", "PRIVATE_HEADER")
        assert "PRIVATE" not in response.stdout + response.stderr
        print(
            json.dumps(
                {
                    "dryNoTraffic": True,
                    "redirectNotFollowed": True,
                    "missingSetupNoTraffic": True,
                    "exactBodyHeaderReentry": True,
                    "privateOutputExcluded": True,
                }
            )
        )
finally:
    server.shutdown()
    server.server_close()
