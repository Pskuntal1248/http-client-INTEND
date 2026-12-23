import http.server, threading, subprocess, pathlib, tempfile, os, json, time

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-memory-"))


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"x" * (1024 * 1024))

    def log_message(self, *a):
        pass


s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
s.daemon_threads = True
threading.Thread(target=s.serve_forever, daemon=True).start()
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
n = 0


def call(name, args={}, token=None, allow_error=False):
    global n
    n += 1
    p.stdin.write(
        json.dumps({"id": n, "command": name, "args": args, "sessionToken": token})
        + "\n"
    )
    p.stdin.flush()
    r = json.loads(p.stdout.readline())
    if not allow_error:
        assert r["ok"], r
    return r.get("value") if r["ok"] else r


def rss():
    return next(
        x
        for x in pathlib.Path(f"/proc/{p.pid}/status").read_text().splitlines()
        if x.startswith("VmRSS:")
    )


try:
    o = call("load_workspace")
    t = o["sessionToken"]
    env = o["workspace"]["environments"][0]
    baseline = rss()
    ids = []
    for i in range(50):
        r = dict(
            id=str(i),
            name="1MB fixture",
            collection="Memory",
            method="GET",
            protocol="http",
            url=f"http://127.0.0.1:{s.server_port}",
            body="",
            variables="{}",
            headers=[],
            params=[],
            captures=[],
            assertions=[],
            auth={"kind": "none"},
        )
        id = call("start_request", {"request": r, "environment": env}, t)
        ids.append(id)
        while True:
            run = call("poll_run", {"id": id}, t)
            if run["state"] == "complete":
                break
            assert run["state"] != "error", run
            time.sleep(0.01)
    oldest = call("poll_run", {"id": ids[0]}, t, True)
    assert not oldest["ok"]
    assert call("poll_run", {"id": ids[-1]}, t)["state"] == "complete"
    result = {
        "baselineRss": baseline,
        "after50OneMbResponsesRss": rss(),
        "oldestEvicted": True,
        "newestRetained": True,
        "note": "8 MB completed payload budget, not an RSS cap. JDK heap retains allocation capacity.",
    }
    (root / "memory-results.json").write_text(json.dumps(result, indent=2))
    print(root)
    print(json.dumps(result, indent=2))
finally:
    p.terminate()
    p.wait()
    s.shutdown()
