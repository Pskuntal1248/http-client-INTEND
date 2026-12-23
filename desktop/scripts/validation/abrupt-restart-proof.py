"""SIGKILL during large saves. Process-crash test, not physical power-loss proof."""

import subprocess, tempfile, pathlib, os, json, time

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-abrupt-proof-"))
java = str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java")


def start():
    return subprocess.Popen(
        [java, "-jar", "java-backend/target/intend-runtime.jar"],
        env={**os.environ, "INTEND_DATA": str(root)},
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    )


def call(p, id, name, args={}, token=None):
    p.stdin.write(
        json.dumps({"id": id, "command": name, "args": args, "sessionToken": token})
        + "\n"
    )
    p.stdin.flush()
    r = json.loads(p.stdout.readline())
    assert r["ok"], r
    return r["value"]


def request(i):
    return dict(
        id=str(i),
        name="Synthetic " + str(i),
        collection="Crash fixture",
        protocol="http",
        method="GET",
        url="http://127.0.0.1:1",
        body="x" * 4000,
        variables="{}",
        auth={"kind": "none"},
        headers=[],
        params=[],
        assertions=[],
        captures=[],
    )


p = start()
opened = call(p, 1, "load_workspace")
w = opened["workspace"]
w["name"] = "Before crash"
call(p, 2, "save_workspace", {"workspace": w}, opened["sessionToken"])
w["name"] = "Seed large revision"
w["requests"] = [request(i) for i in range(1500)]
call(p, 4, "save_workspace", {"workspace": w}, opened["sessionToken"])
call(
    p,
    3,
    "set_secret",
    {"key": "request:0:auth", "value": "SESSION-ONLY-PRIVATE"},
    opened["sessionToken"],
)
p.kill()
p.wait()
checks = []
try:
    for cycle, delay in enumerate([0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.7, 1, 1.5]):
        p = start()
        opened = call(p, 1, "load_workspace")
        token = opened["sessionToken"]
        state = opened["workspace"]
        assert state["name"] == "Before crash" or state["name"].startswith(
            ("Crash candidate ", "Seed large")
        )
        w = {
            **state,
            "name": "Crash candidate " + str(cycle),
            "requests": [request(i) for i in range(1500)],
        }
        frame = (
            json.dumps(
                {
                    "id": 2,
                    "command": "save_workspace",
                    "args": {"workspace": w},
                    "sessionToken": token,
                }
            )
            + "\n"
        )
        p.stdin.write(frame)
        p.stdin.flush()
        time.sleep(delay)
        p.kill()
        p.wait()
        primary = root / "workspace-v3.json"
        backup = root / "workspace-v3.previous.json"
        main = json.loads(primary.read_text())
        assert main["name"] == "Before crash" or main["name"].startswith(
            ("Crash candidate ", "Seed large")
        )
        assert "SESSION-ONLY-PRIVATE" not in primary.read_text()
        previous = json.loads(backup.read_text()) if backup.exists() else None
        checks.append(
            {
                "killDelaySeconds": delay,
                "primaryRevision": main["name"],
                "primaryRequests": len(main["requests"]),
                "pendingExists": (root / "workspace-v3.pending.json").exists(),
                "backupValid": previous is not None,
            }
        )
    p = start()
    opened = call(p, 1, "load_workspace")
    assert (
        call(p, 3, "runtime_status", token=opened["sessionToken"])["activeRequests"]
        == 0
    )
    p.kill()
    p.wait()
    result = {
        "cycles": checks,
        "reloadSucceeded": True,
        "secretNeverPersisted": True,
        "scope": "Linux process SIGKILL during serialized ~6MB saves. Not native or filesystem power-loss acceptance.",
    }
    (root / "restart-results.json").write_text(json.dumps(result, indent=2))
    print(root)
    print(json.dumps(result, indent=2))
finally:
    if p.poll() is None:
        p.kill()
        p.wait()
