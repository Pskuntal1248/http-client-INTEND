"""Actual Java process, concurrent loopback I/O and isolated synthetic data only."""

import concurrent.futures as F, threading, subprocess, tempfile, pathlib, os, json, time, http.server, hashlib

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-runtime-stress-"))
hits = {}
lock = threading.Lock()


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        with lock:
            hits[self.path] = hits.get(self.path, 0) + 1
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        try:
            if self.path == "/slow":
                self.wfile.write(b"{")
                self.wfile.flush()
                time.sleep(8)
                self.wfile.write(b'"done":true}')
            else:
                self.wfile.write(b'{"ok":true,"secret":"response-private"}')
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_POST(self):
        self.do_GET()

    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
server.daemon_threads = True
threading.Thread(target=server.serve_forever, daemon=True).start()
java = str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java")
process = subprocess.Popen(
    [java, "-jar", "java-backend/target/intend-runtime.jar"],
    env={**os.environ, "INTEND_DATA": str(root)},
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    text=True,
)
pending = {}
write = threading.Lock()
counter = 0


def reader():
    for line in process.stdout:
        result = json.loads(line)
        future = pending.pop(result.get("id"), None)
        if future:
            future.set_result(result)


threading.Thread(target=reader, daemon=True).start()


def command(name, args=None, token=None, allow_error=False):
    global counter
    future = F.Future()
    with write:
        counter += 1
        id = counter
        pending[id] = future
        process.stdin.write(
            json.dumps(
                {"id": id, "command": name, "args": args or {}, "sessionToken": token}
            )
            + "\n"
        )
        process.stdin.flush()
    result = future.result(timeout=20)
    if not allow_error:
        assert result["ok"], result
    return result.get("value") if result["ok"] else result


def request(id, path="/ok"):
    return dict(
        id=id,
        name="Synthetic " + id,
        collection="Stress",
        protocol="http",
        method="GET",
        url=f"http://127.0.0.1:{server.server_port}{path}",
        body="",
        variables="{}",
        headers=[],
        params=[],
        captures=[],
        assertions=[],
        auth={"kind": "none", "secret": "", "username": ""},
    )


results = {}
try:
    opened = command("load_workspace")
    token = opened["sessionToken"]
    env = opened["workspace"]["environments"][0]
    ids = [
        command(
            "start_request",
            {"request": request(str(i), "/slow"), "environment": env},
            token,
        )
        for i in range(8)
    ]
    deadline = time.monotonic() + 5
    while hits.get("/slow", 0) < 8 and time.monotonic() < deadline:
        time.sleep(0.01)
    assert hits.get("/slow", 0) == 8, hits
    rejected = command(
        "start_request",
        {"request": request("ninth", "/slow"), "environment": env},
        token,
        True,
    )
    assert not rejected["ok"] and "Eight sessions" in rejected["error"]
    started = time.monotonic()
    with F.ThreadPoolExecutor(max_workers=12) as pool:
        list(pool.map(lambda id: command("cancel_run", {"id": id}, token), ids))
        statuses = list(
            pool.map(lambda _: command("runtime_status", token=token), range(200))
        )
    latency = time.monotonic() - started
    assert latency < 10 and all(s["activeRequests"] == 0 for s in statuses)
    assert all(
        command("poll_run", {"id": id}, token)["state"] == "cancelled" for id in ids
    )
    results["concurrency"] = {
        "eightActiveNinthRejected": True,
        "cancelAllAnd200StatusSeconds": round(latency, 3),
        "noActiveAfterCancellation": True,
    }
    completed = []
    for i in range(115):
        id = command(
            "start_request", {"request": request("repeat"), "environment": env}, token
        )
        for _ in range(100):
            state = command("poll_run", {"id": id}, token)
            if state["state"] not in ["running", "connecting"]:
                break
            time.sleep(0.005)
        assert state["state"] == "complete" and state["status"] == 200, state
        completed.append(id)
    assert len(set(completed)) == 115
    evicted = command("poll_run", {"id": completed[0]}, token, True)
    assert not evicted["ok"] and "Unknown session" in evicted["error"]
    assert command("poll_run", {"id": completed[-1]}, token)["state"] == "complete"
    results["boundedEviction"] = {"oldestExpired": True, "newestAvailable": True}
    results["repeatedRequests"] = {"distinctExecutions": 115, "successful": 115}
    invalid = request("invalid", "/must-not-send")
    invalid.update(method="POST", jsonComments=True, body='{"x":1,}')
    id = command("start_request", {"request": invalid, "environment": env}, token)
    time.sleep(0.1)
    state = command("poll_run", {"id": id}, token)
    assert state["state"] == "error" and hits.get("/must-not-send", 0) == 0
    results["invalidBodyNoNetwork"] = True
    workspace = opened["workspace"]
    workspace["requests"] = [request("saved")]
    workspace["requests"][0]["auth"] = {
        "kind": "bearer",
        "secret": "NEVER-DISK-SECRET",
        "username": "",
    }
    command(
        "set_secret", {"key": "request:saved:auth", "value": "NEVER-DISK-SECRET"}, token
    )
    for i in range(30):
        workspace["name"] = "Durable revision " + str(i)
        command("save_workspace", {"workspace": workspace}, token)
    primary = root / "workspace-v3.json"
    backup = root / "workspace-v3.previous.json"
    assert json.loads(primary.read_text())["name"] == "Durable revision 29"
    assert json.loads(backup.read_text())["name"] == "Durable revision 28"
    assert "NEVER-DISK-SECRET" not in primary.read_text() + backup.read_text()
    good = primary.read_bytes()
    backup_hash = hashlib.sha256(backup.read_bytes()).hexdigest()
    primary.write_text("{CORRUPT")
    failure = command("save_workspace", {"workspace": workspace}, token, True)
    assert not failure["ok"]
    assert (
        primary.read_text() == "{CORRUPT"
        and hashlib.sha256(backup.read_bytes()).hexdigest() == backup_hash
    )
    primary.write_bytes(good)
    results["persistence"] = {
        "sequentialSaves": 30,
        "lastCompleteBackup": True,
        "secretExcluded": True,
        "corruptionFailsClosedPreservesEvidence": True,
    }
    password = "stress-fixture-password"
    command("save_encrypted_secrets", {"password": password}, token)
    encrypted = root / "session-secrets.enc.json"
    original = encrypted.read_bytes()
    assert b"NEVER-DISK-SECRET" not in original and password.encode() not in original
    command("clear_session", token=token)
    wrong = command(
        "unlock_encrypted_secrets", {"password": "wrong-password-value"}, token, True
    )
    assert not wrong["ok"]
    command("unlock_encrypted_secrets", {"password": password}, token)
    altered = json.loads(original)
    altered["ciphertext"] = ("A" if altered["ciphertext"][0] != "A" else "B") + altered[
        "ciphertext"
    ][1:]
    encrypted.write_text(json.dumps(altered))
    tampered = command("unlock_encrypted_secrets", {"password": password}, token, True)
    assert not tampered["ok"]
    encrypted.write_bytes(original)
    project = command(
        "create_project", {"name": "Isolation fixture", "description": "synthetic"}
    )
    switched = command("load_workspace", {"projectId": project["id"]})
    stale = command("runtime_status", token=token, allow_error=True)
    assert not stale["ok"]
    missing = command(
        "unlock_encrypted_secrets",
        {"password": password},
        switched["sessionToken"],
        True,
    )
    assert not missing["ok"]
    results["secrets"] = {
        "encryptedAtRestNoPassword": True,
        "wrongPasswordRejected": True,
        "tamperRejected": True,
        "staleSessionRejected": True,
        "crossProjectSnapshotAbsent": True,
    }
    results["serverHits"] = hits
    results["elapsedSeconds"] = round(time.monotonic() - started, 2)
    (root / "stress-results.json").write_text(json.dumps(results, indent=2))
    print(root)
    print(json.dumps(results, indent=2))
finally:
    process.terminate()
    process.wait(timeout=5)
    server.shutdown()
