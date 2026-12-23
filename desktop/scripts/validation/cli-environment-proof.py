"""Actual Java subprocesses, isolated fixture data and loopback only."""

import pathlib, tempfile, subprocess, os, json, threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

root = pathlib.Path(__file__).resolve().parents[2]
out = pathlib.Path(tempfile.mkdtemp(prefix="intend-cli-environment-"))
data = out / "data"
data.mkdir()
hits = []


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        hits.append(self.path)
        body = b'{"id":"ci"}'
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
w = {
    "version": 1,
    "name": "CLI fixture",
    "selectedEnvironment": "local",
    "environments": [
        {
            "id": "local",
            "name": "Local",
            "values": [
                {
                    "key": "BASE",
                    "value": "https://example.invalid",
                    "enabled": True,
                    "secret": False,
                }
            ],
        },
        {
            "id": "ci",
            "name": "CI",
            "values": [
                {
                    "key": "BASE",
                    "value": "http://127.0.0.1:" + str(server.server_port),
                    "enabled": True,
                    "secret": False,
                }
            ],
        },
    ],
    "requests": [
        {
            "id": "r",
            "name": "Fixture",
            "collection": "CLI",
            "environmentId": "local",
            "protocol": "http",
            "method": "GET",
            "url": "{{BASE}}/ok",
            "headers": [],
            "params": [],
            "body": "",
            "variables": "{}",
            "auth": {"kind": "none", "username": "", "secret": ""},
            "assertions": [{"target": "/id", "operator": "equals", "expected": "ci"}],
            "captures": [],
            "notes": "",
        }
    ],
}
path = data / "workspace-v3.json"
path.write_text(json.dumps(w))
before = path.read_bytes()
env = os.environ.copy()
env["INTEND_DATA"] = str(data)
java = str(pathlib.Path(env["JAVA_HOME"]) / "bin/java")


def cli(*args):
    return subprocess.run(
        [
            java,
            "-jar",
            str(root / "java-backend/target/intend-runtime.jar"),
            "cli",
            *args,
        ],
        env=env,
        capture_output=True,
        text=True,
        timeout=15,
    )


try:
    for args in [
        ("run", "--request", "r", "--environment", "missing", "--allow-send"),
        (
            "run",
            "--request",
            "r",
            "--environment",
            "ci",
            "--allow-send",
            "--allow-send",
        ),
        ("run", "--request", "r", "--environmnt", "ci", "--allow-send"),
    ]:
        r = cli(*args)
        assert r.returncode != 0 and not hits and not r.stdout, (
            args,
            r.returncode,
            r.stdout,
        )
    r = cli("run", "--request", "r", "--environment", "ci", "--allow-send")
    assert r.returncode == 0, r.stderr
    reply = json.loads(r.stdout)
    assert (
        reply["body"] == '{"id":"ci"}'
        and reply["tests"][0]["passed"]
        and hits == ["/ok"]
    )
    assert path.read_bytes() == before
    report = {
        "invalidFlagsNoSend": True,
        "unknownEnvironmentNoSend": True,
        "explicitOverridePin": True,
        "actualSubprocess": True,
        "actualLoopback": True,
        "assertionsPassed": True,
        "workspaceUnchanged": True,
    }
    (out / "results.json").write_text(json.dumps(report, indent=2))
    print(out)
    print(json.dumps(report, indent=2))
finally:
    server.shutdown()
    server.server_close()
