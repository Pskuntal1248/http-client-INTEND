"""Actual packaged Java CLI exact stdin approval against loopback fixture only."""

import subprocess, threading, http.server, json, tempfile, pathlib, os, re

root = pathlib.Path(__file__).resolve().parents[2]
out = pathlib.Path(tempfile.mkdtemp(prefix="intend-cli-ai-"))
hits = []


class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        hits.append(data)
        body = json.dumps(
            {
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": "fixture CLI only,no real model",
                        }
                    }
                ]
            }
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=s.serve_forever, daemon=True).start()
r = dict(
    id="ai",
    name="Fixture AI",
    collection="C",
    protocol="ai",
    method="POST",
    url=f"http://127.0.0.1:{s.server_port}/v1",
    headers=[],
    params=[],
    body="CLI private fixture prompt",
    variables="{}",
    auth=dict(kind="none", username="", secret=""),
    assertions=[],
    captures=[],
    notes="",
    ai=dict(provider="custom", model="fixture", system="", maxOutputTokens=100),
)
w = dict(
    version=1,
    name="Fixture",
    requests=[r],
    environments=[dict(id="local", name="Local", values=[])],
    selectedEnvironment="local",
)
(out / "workspace-v3.json").write_text(json.dumps(w))
env = os.environ.copy()
env["INTEND_DATA"] = str(out)
java = str(pathlib.Path(env["JAVA_HOME"]) / "bin/java")
cmd = [
    java,
    "-jar",
    str(root / "java-backend/target/intend-runtime.jar"),
    "cli",
    "ai-run",
    "--request",
    "ai",
]
try:
    p = subprocess.run(
        cmd, input="yes\n", text=True, capture_output=True, env=env, timeout=20
    )
    assert p.returncode == 3 and not hits and not p.stdout
    p = subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=env,
    )
    lines = []
    for line in p.stderr:
        lines.append(line)
        m = re.search(r"type APPROVE ([a-f0-9]{64})", line)
        if m:
            assert not hits
            p.stdin.write("APPROVE " + m.group(1) + "\n")
            p.stdin.flush()
            break
    stdout, stderr = p.communicate(timeout=20)
    assert p.returncode == 0 and len(hits) == 1 and "fixture CLI only" in stdout
    assert hits[0]["messages"][0]["content"] == "CLI private fixture prompt"
    (out / "terminal-evidence.txt").write_text(
        "".join(lines) + stderr + "\nSTDOUT\n" + stdout
    )
    print(
        "VERIFIED actualCLI decline0calls exactreview approved1call,payloadunchanged,evidence",
        out,
    )
finally:
    s.shutdown()
    s.server_close()
