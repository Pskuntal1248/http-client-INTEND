"""Real raw WebSocket fragmented UTF-8 overflow, before final continuation."""

import socket, threading, base64, hashlib, struct, json, subprocess, pathlib, tempfile, os, time

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-ws-fragment-"))
server = socket.socket()
server.bind(("127.0.0.1", 0))
server.listen()
sent = []


def peer():
    conn, _ = server.accept()
    try:
        raw = b""
        while not raw.endswith(b"\r\n\r\n"):
            raw += conn.recv(1)
        key = next(
            line.split(b":", 1)[1].strip()
            for line in raw.split(b"\r\n")
            if line.lower().startswith(b"sec-websocket-key:")
        )
        accept = base64.b64encode(
            hashlib.sha1(key + b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest()
        )
        conn.sendall(
            b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
            + accept
            + b"\r\n\r\n"
        )
        payload = ("€" * 240000).encode()
        for i in range(4):
            conn.sendall(
                bytes([1 if i == 0 else 0, 127])
                + struct.pack("!Q", len(payload))
                + payload
            )
            sent.append(len(payload))
            time.sleep(0.03)
        time.sleep(0.5)  # no FIN frame ever sent
    except (BrokenPipeError, ConnectionResetError):
        pass
    finally:
        conn.close()


thread = threading.Thread(target=peer, daemon=True)
thread.start()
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


def call(name, args={}, token=None):
    global n
    n += 1
    p.stdin.write(
        json.dumps(dict(id=n, command=name, args=args, sessionToken=token)) + "\n"
    )
    p.stdin.flush()
    r = json.loads(p.stdout.readline())
    assert r["ok"], r
    return r["value"]


try:
    opened = call("load_workspace")
    token = opened["sessionToken"]
    request = dict(
        id="ws",
        name="Fragment fixture",
        collection="Test",
        method="GET",
        protocol="websocket",
        url=f"ws://127.0.0.1:{server.getsockname()[1]}/",
        body="",
        variables="{}",
        headers=[],
        params=[],
        captures=[],
        assertions=[],
        auth={"kind": "none"},
    )
    id = call(
        "start_request",
        {"request": request, "environment": opened["workspace"]["environments"][0]},
        token,
    )
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        run = call("poll_run", {"id": id}, token)
        if run["state"] not in ("connecting", "running"):
            break
        time.sleep(0.02)
    assert run["state"] == "error" and "UTF-8 limit" in run["error"], run
    assert call("runtime_status", token=token)["activeRequests"] == 0
    result = dict(
        rejectedBeforeFin=True,
        error=run["error"],
        sentFragmentBytes=sent,
        runtimeResponsive=True,
        scope="Raw loopback WebSocket; no native WebView acceptance",
    )
    (root / "ws-fragment-results.json").write_text(json.dumps(result, indent=2))
    print(root)
    print(json.dumps(result, indent=2))
finally:
    p.terminate()
    p.wait()
    server.close()
    thread.join(2)
