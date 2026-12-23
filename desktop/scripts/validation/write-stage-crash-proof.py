"""Linux inotify-triggered process kill at observed save stages, not power loss."""

import ctypes, os, subprocess, pathlib, tempfile, json, threading, struct, time, signal, select

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-write-stage-"))
java = str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java")
lib = ctypes.CDLL(None, use_errno=True)


def start():
    return subprocess.Popen(
        [java, "-jar", "java-backend/target/intend-runtime.jar"],
        env={**os.environ, "INTEND_DATA": str(root)},
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    )


def call(p, n, name, args={}, token=None):
    p.stdin.write(
        json.dumps(dict(id=n, command=name, args=args, sessionToken=token)) + "\n"
    )
    p.stdin.flush()
    r = json.loads(p.stdout.readline())
    assert r["ok"], r
    return r["value"]


def request(i):
    return dict(
        id=str(i),
        name="Synthetic " + str(i),
        collection="Stage fixture",
        protocol="http",
        method="GET",
        url="http://127.0.0.1:1",
        body="x" * 6000,
        variables="{}",
        auth={"kind": "none"},
        headers=[],
        params=[],
        assertions=[],
        captures=[],
    )


p = start()
o = call(p, 1, "load_workspace")
w = o["workspace"]
w["name"] = "Seed"
w["requests"] = [request(i) for i in range(1800)]
call(p, 2, "save_workspace", {"workspace": w}, o["sessionToken"])
p.kill()
p.wait()
checks = []
for stage in ["backup-modify", "pending-modify", "primary-replace"]:
    p = start()
    o = call(p, 1, "load_workspace")
    w = o["workspace"]
    w["name"] = "Candidate " + stage
    fd = lib.inotify_init1(os.O_NONBLOCK)
    assert fd >= 0
    assert lib.inotify_add_watch(fd, str(root).encode(), 0x100 | 0x2 | 0x80) >= 0
    frame = (
        json.dumps(
            dict(
                id=2,
                command="save_workspace",
                args={"workspace": w},
                sessionToken=o["sessionToken"],
            )
        )
        + "\n"
    )
    errors = []

    def feed():
        try:
            p.stdin.write(frame)
            p.stdin.flush()
        except (BrokenPipeError, OSError) as e:
            errors.append(type(e).__name__)

    writer = threading.Thread(target=feed)
    writer.start()
    observed = None
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline and observed is None:
        if not select.select([fd], [], [], 0.02)[0]:
            continue
        data = os.read(fd, 65536)
        at = 0
        while at + 16 <= len(data):
            wd, mask, cookie, length = struct.unpack_from("iIII", data, at)
            name = data[at + 16 : at + 16 + length].split(b"\0", 1)[0].decode()
            at += 16 + length
            matches = (
                (
                    stage == "backup-modify"
                    and name.startswith(".intend-backup-")
                    and mask & 0x2
                )
                or (
                    stage == "pending-modify"
                    and name == "workspace-v3.pending.json"
                    and mask & 0x2
                )
                or (
                    stage == "primary-replace"
                    and name == "workspace-v3.json"
                    and mask & 0x80
                )
            )
            if matches:
                os.kill(p.pid, signal.SIGSTOP)
                observed = {
                    "name": name,
                    "mask": mask,
                    "pendingBytes": (
                        (root / "workspace-v3.pending.json").stat().st_size
                        if (root / "workspace-v3.pending.json").exists()
                        else None
                    ),
                }
                break
    os.close(fd)
    assert observed is not None, stage
    p.kill()
    p.wait()
    writer.join()
    primary = json.loads((root / "workspace-v3.json").read_text())
    assert len(primary["requests"]) == 1800
    backup = root / "workspace-v3.previous.json"
    previous = json.loads(backup.read_text()) if backup.exists() else None
    assert stage == "backup-modify" or previous is not None
    q = start()
    opened = call(q, 1, "load_workspace")
    assert len(opened["workspace"]["requests"]) == 1800
    q.kill()
    q.wait()
    checks.append(
        dict(
            stage=stage,
            observed=observed,
            primary=primary["name"],
            backup=previous["name"] if previous else None,
            reload=True,
        )
    )
result = dict(
    checks=checks,
    scope="Linux process SIGSTOP/SIGKILL on filesystem notification; observer may run after the write stage advances. Not physical power loss or target filesystem acceptance.",
)
(root / "write-stage-results.json").write_text(json.dumps(result, indent=2))
print(root)
print(json.dumps(result, indent=2))
