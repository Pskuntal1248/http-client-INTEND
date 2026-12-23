"""Run under a disposable DBus/Secret Service with a temporary HOME, fixture credential only."""

import pathlib, subprocess, os, json, tempfile, threading, http.server, time

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-keychain-proof-"))
java = os.environ.get(
    "INTEND_TEST_JAVA", str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java")
)
hits = []


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        hits.append(self.path)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"{}")

    def log_message(self, *a):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
proc = subprocess.Popen(
    [java, "-jar", "java-backend/target/intend-runtime.jar"],
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    text=True,
    env={**os.environ, "INTEND_DATA": str(root / "data")},
)
counter = 0


def cmd(name, args=None, token=None, ok=True):
    global counter
    counter += 1
    proc.stdin.write(
        json.dumps(
            {"id": counter, "command": name, "args": args or {}, "sessionToken": token}
        )
        + "\n"
    )
    proc.stdin.flush()
    r = json.loads(proc.stdout.readline())
    assert r["ok"] == ok, r
    return r.get("value", r)


try:
    loaded = cmd("load_workspace")
    token = loaded["sessionToken"]
    r = dict(
        id="fixture",
        name="Fixture",
        collection="Fixture",
        protocol="http",
        method="GET",
        url=f"http://127.0.0.1:{server.server_address[1]}/api",
        body="",
        variables="{}",
        notes="",
        headers=[],
        params=[],
        assertions=[],
        captures=[],
        auth={"kind": "bearer", "username": "", "secret": ""},
    )
    cmd(
        "set_secret",
        {"key": "request:fixture:auth", "value": "fixture-keychain-value"},
        token,
    )

    def key(action, request=r, ok=True):
        return cmd(
            "keychain_auth",
            {"request": request, "action": action, "approved": True},
            token,
            ok,
        )

    assert "fixture-keychain-value" not in json.dumps(key("save"))
    cmd("clear_session", token=token)
    reply = key("load")
    assert reply["backend"] in [
        "FREEDESKTOP",
        "GNOME_KEYRING",
        "SECRET_SERVICE",
        "KDE",
        "KWALLET",
    ], reply

    def send(request):
        run = cmd(
            "start_request",
            {"request": request, "environment": loaded["workspace"]["environments"][0]},
            token,
        )
        for _ in range(200):
            state = cmd("poll_run", {"id": run}, token)
            if state["state"] not in ["connecting", "running"]:
                return state
            time.sleep(0.02)
        raise AssertionError("timeout")

    assert send(r)["state"] == "complete" and hits == ["/api"]
    altered = {**r, "url": r["url"] + "-changed"}
    before = len(hits)
    cmd(
        "start_request",
        {"request": altered, "environment": loaded["workspace"]["environments"][0]},
        token,
        False,
    )
    assert len(hits) == before
    # A blank preserve sync must keep the keychain binding.
    cmd(
        "set_secret",
        {"key": "request:fixture:auth", "value": "", "preserveIfEmpty": True},
        token,
    )
    cmd(
        "start_request",
        {"request": altered, "environment": loaded["workspace"]["environments"][0]},
        token,
        False,
    )
    assert len(hits) == before
    # Deliberate replacement is explicit reauthorization and removes the prior binding.
    cmd(
        "set_secret",
        {
            "key": "request:fixture:auth",
            "value": "fixture-replacement",
            "preserveIfEmpty": False,
        },
        token,
    )
    assert send(altered)["state"] == "complete" and hits[-1] == "/api-changed"
    key("load", altered, False)
    key("delete")
    key("load", ok=False)
    assert not list((root / "data").glob("**/*secret*"))
    assert all(
        "fixture-keychain-value" not in f.read_text()
        for f in (root / "data").rglob("*")
        if f.is_file()
    )
    result = {
        "nativeBackend": reply["backend"],
        "actualSaveClearLoadDelete": True,
        "destinationBindingReject": True,
        "missingLoadReject": True,
        "noSecretReply": True,
        "noPlaintextSecretFiles": True,
        "isolatedFixtureOnly": True,
        "destinationEditNeverSent": True,
        "blankPreserveKeepsBinding": True,
        "explicitReplacementAllowsNewDestination": True,
    }
    (root / "results.json").write_text(json.dumps(result, indent=2))
    print(root)
    print(json.dumps(result, indent=2))
finally:
    proc.terminate()
    proc.wait(timeout=5)
    server.shutdown()
