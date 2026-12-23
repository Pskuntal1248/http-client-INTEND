"""Malformed and oversized input must not kill the real Java stdio runtime."""

import subprocess, tempfile, pathlib, os, json

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-frame-proof-"))
process = subprocess.Popen(
    [
        str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java"),
        "-jar",
        "java-backend/target/intend-runtime.jar",
    ],
    env={**os.environ, "INTEND_DATA": str(root)},
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
)


def send(frame):
    process.stdin.write(frame + b"\n")
    process.stdin.flush()
    return json.loads(process.stdout.readline())


try:
    malformed = send(b"{broken")
    assert not malformed["ok"] and malformed["id"] is None, malformed
    oversized = send(b"x" * (24 * 1024 * 1024 + 1))
    assert not oversized["ok"] and "24 MB" in oversized["error"], oversized
    loaded = send(
        json.dumps({"id": 3, "command": "load_workspace", "args": {}}).encode()
    )
    assert loaded["ok"] and loaded["id"] == 3, loaded
    result = {
        "malformed": malformed,
        "oversized": oversized,
        "nextLoadSucceeded": loaded["ok"],
    }
    (root / "frame-results.json").write_text(json.dumps(result, indent=2))
    print("Real stdio rejected invalid frames then accepted next command:", root)
finally:
    process.terminate()
    process.wait(timeout=5)
