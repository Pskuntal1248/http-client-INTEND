"""Real Java stdio + loopback streams exceeding old one-shot deadlines. No user data."""

import http.server, threading, time, tempfile, subprocess, os, json, pathlib


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        sse = self.path == "/events"
        duration = 65 if sse else 33
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream" if sse else "text/plain")
        self.end_headers()
        for i in range(duration):
            self.wfile.write((("data: " + str(i) + "\n\n") if sse else "x").encode())
            self.wfile.flush()
            time.sleep(1)

    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
root = pathlib.Path(tempfile.mkdtemp(prefix="intend-idle-proof-"))
java = str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java")
process = subprocess.Popen(
    [java, "-jar", "java-backend/target/intend-runtime.jar"],
    env={**os.environ, "INTEND_DATA": str(root)},
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    text=True,
)
counter = 0


def command(name, args={}, token=None):
    global counter
    counter += 1
    process.stdin.write(
        json.dumps(
            {"id": counter, "command": name, "args": args, "sessionToken": token}
        )
        + "\n"
    )
    process.stdin.flush()
    response = json.loads(process.stdout.readline())
    assert response["ok"], response
    return response["value"]


try:
    opened = command("load_workspace")
    token = opened["sessionToken"]
    environment = opened["workspace"]["environments"][0]
    ids = {}
    for protocol, path in [("http", "/body"), ("sse", "/events")]:
        request = {
            "id": protocol,
            "name": protocol,
            "collection": "Idle proof",
            "method": "GET",
            "protocol": protocol,
            "url": f"http://127.0.0.1:{server.server_port}{path}",
            "body": "",
            "variables": "{}",
            "headers": [],
            "params": [],
            "assertions": [],
            "captures": [],
            "auth": {"kind": "none"},
        }
        ids[protocol] = command(
            "start_request", {"request": request, "environment": environment}, token
        )
    deadline = time.monotonic() + 78
    results = {}
    while time.monotonic() < deadline:
        for protocol, id in ids.items():
            result = command("poll_run", {"id": id}, token)
            if result["state"] not in ["running", "connecting"]:
                results[protocol] = result
        if len(results) == 2:
            break
        time.sleep(1)
    assert len(results) == 2, results
    for protocol, result in results.items():
        assert result["state"] == "complete", result
    assert results["http"]["elapsedMs"] >= 32000
    assert results["sse"]["elapsedMs"] >= 64000
    (root / "stream-results.json").write_text(json.dumps(results, indent=2))
    print(
        "Actual Java streams passed old30s/60s timer boundaries:",
        root,
        {k: v["elapsedMs"] for k, v in results.items()},
    )
finally:
    process.terminate()
    process.wait(timeout=5)
    server.shutdown()
