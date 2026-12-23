"""New failure-path probes against real Java child and local HTTP only."""

import http.server, threading, subprocess, pathlib, tempfile, os, json, time, socket

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-network-failure-"))
hits = {}
seen = {}


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        hits[self.path] = hits.get(self.path, 0) + 1
        seen[self.path] = dict(self.headers)
        if self.path == "/disconnect":
            self.connection.shutdown(socket.SHUT_RDWR)
            self.connection.close()
            return
        if self.path == "/redirect":
            self.send_response(302)
            self.send_header("Location", "/redirect-target")
            self.end_headers()
            return
        self.send_response(500 if self.path == "/server-error" else 200)
        if self.path == "/set-cookie":
            self.send_header("Set-Cookie", "private_cookie=must-not-replay; Path=/")
        self.end_headers()
        try:
            if self.path == "/idle":
                self.wfile.write(b"x")
                self.wfile.flush()
                time.sleep(34)
                self.wfile.write(b"y")
            elif self.path == "/large":
                self.wfile.write(b"x" * (2 * 1024 * 1024 + 100))
            elif self.path == "/megabyte":
                self.wfile.write(b"x" * (1024 * 1024))
            else:
                self.wfile.write(b'{"ok":true}')
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
server.daemon_threads = True
threading.Thread(target=server.serve_forever, daemon=True).start()
p = subprocess.Popen(
    [
        str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java"),
        "-jar",
        "java-backend/target/intend-runtime.jar",
    ],
    env={**os.environ, "INTEND_DATA": str(root)},
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    text=True,
)
seq = 0


def call(name, args={}, token=None):
    global seq
    seq += 1
    p.stdin.write(
        json.dumps({"id": seq, "command": name, "args": args, "sessionToken": token})
        + "\n"
    )
    p.stdin.flush()
    r = json.loads(p.stdout.readline())
    assert r["ok"], r
    return r["value"]


def req(path):
    return dict(
        id=path,
        name=path,
        collection="Failure probes",
        method="GET",
        protocol="http",
        url=f"http://127.0.0.1:{server.server_port}{path}",
        body="",
        variables="{}",
        headers=[],
        params=[],
        captures=[],
        assertions=[],
        auth={"kind": "none"},
    )


try:
    opened = call("load_workspace")
    token = opened["sessionToken"]
    env = opened["workspace"]["environments"][0]
    results = {}

    def execute(request):
        id = call("start_request", {"request": request, "environment": env}, token)
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            run = call("poll_run", {"id": id}, token)
            if run["state"] not in ["running", "connecting"]:
                return run
            time.sleep(0.05)
        raise AssertionError("Did not settle")

    redirect = execute(req("/redirect"))
    assert redirect["status"] == 302 and hits.get("/redirect-target", 0) == 0
    results["redirectNotFollowed"] = True
    error = execute(req("/server-error"))
    assert (
        error["state"] == "complete"
        and error["status"] == 500
        and hits["/server-error"] == 1
    )
    results["http500NoAppRetry"] = True
    broken = execute(req("/disconnect"))
    assert broken["state"] == "error" and hits["/disconnect"] == 1, hits
    results["disconnect"] = {
        "reportedError": True,
        "observedServerConnections": hits["/disconnect"],
    }
    assert execute(req("/set-cookie"))["status"] == 200
    assert execute(req("/cookie-check"))["status"] == 200
    assert "Cookie" not in seen["/cookie-check"]
    results["cookieNotImplicitlyReplayed"] = True
    invalid = req("/header-must-not-send")
    invalid["headers"] = [
        dict(key="X-Test", value="abc\r\nInjected: bad", enabled=True, secret=False)
    ]
    bad = execute(invalid)
    assert bad["state"] == "error" and hits.get("/header-must-not-send", 0) == 0
    results["headerInjectionRejectedBeforeNetwork"] = True
    large = execute(req("/large"))
    assert large["state"] == "error" and "2 MB" in large["error"]
    results["responseLimitVisible"] = True
    started = time.monotonic()
    idle = execute(req("/idle"))
    elapsed = time.monotonic() - started
    assert (
        idle["state"] == "error"
        and "idle timeout" in idle["error"]
        and 29 <= elapsed <= 36
    )
    results["actualSilenceIdleTimeout"] = {
        "seconds": round(elapsed, 2),
        "message": idle["error"],
    }
    assert execute(req("/after-failures"))["status"] == 200
    results["runtimeHealthyAfterFailures"] = True
    results["hits"] = hits
    (root / "network-results.json").write_text(json.dumps(results, indent=2))
    print(root)
    print(json.dumps(results, indent=2))
finally:
    p.terminate()
    p.wait(timeout=5)
    server.shutdown()
