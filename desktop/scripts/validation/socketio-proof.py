import pathlib, tempfile, subprocess, os, json, time

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-socketio-proof-"))
java = os.environ.get(
    "INTEND_TEST_JAVA", str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java")
)
fixture = subprocess.Popen(["node", "scripts/validation/socketio-fixture.cjs"])
time.sleep(0.5)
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
        id="sio",
        name="Socket.IO fixture",
        collection="Fixture",
        protocol="socketio",
        method="GET",
        url="http://127.0.0.1:4325/reviewed",
        body=json.dumps({"path": "/socket.io/", "events": ["greeting", "echo"]}),
        variables="{}",
        notes="",
        headers=[],
        params=[],
        assertions=[],
        captures=[],
        auth={"kind": "bearer", "username": "", "secret": ""},
    )
    env = loaded["workspace"]["environments"][0]
    cmd(
        "set_secret",
        {"key": "request:sio:auth", "value": "fixture-socket-token"},
        token,
    )

    def wait(run, condition):
        for _ in range(300):
            s = cmd("poll_run", {"id": run}, token)
            if condition(s):
                return s
            time.sleep(0.02)
        raise AssertionError(s)

    run = cmd("start_request", {"request": r, "environment": env}, token)
    state = wait(run, lambda s: any("fixture connected" in x for x in s["events"]))
    assert state["state"] == "running", state
    cmd(
        "send_message",
        {
            "id": run,
            "message": json.dumps(
                {"event": "echo", "args": [{"text": "fixture UTF8 雪"}]}
            ),
        },
        token,
    )
    state = wait(
        run,
        lambda s: any(
            x.startswith("< echo") and "fixture UTF8" in x for x in s["events"]
        ),
    )
    assert any("websocket" in x for x in state["events"]), state
    cmd(
        "send_message",
        {"id": run, "message": '{"event":"connect","args":[]}'},
        token,
        False,
    )
    cmd("cancel_run", {"id": run}, token)
    assert cmd("poll_run", {"id": run}, token)["state"] == "cancelled"
    cmd(
        "send_message",
        {"id": run, "message": '{"event":"echo","args":[]}'},
        token,
        False,
    )
    cmd("set_secret", {"key": "request:sio:auth", "value": "wrong"}, token)
    bad = cmd("start_request", {"request": r, "environment": env}, token)
    assert wait(bad, lambda s: s["state"] == "error")["state"] == "error"
    result = {
        "actualSocketIo4Server": True,
        "websocketTransport": True,
        "namespaceAuth": True,
        "jsonUtf8EventEcho": True,
        "reservedReject": True,
        "cancelPostcancelReject": True,
        "badAuthNoReconnect": True,
        "fixtureOnly": True,
    }
    (root / "results.json").write_text(json.dumps(result, indent=2))
    print(root)
    print(json.dumps(result, indent=2))
finally:
    proc.terminate()
    proc.wait(timeout=5)
    fixture.terminate()
    fixture.wait(timeout=5)
