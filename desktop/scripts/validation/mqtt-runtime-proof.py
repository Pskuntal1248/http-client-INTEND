"""Controlled MQTT wire and actual Java-process acceptance. No external brokers/accounts."""

import concurrent.futures as F, threading, subprocess, tempfile, pathlib, os, json, time, socket, importlib.util, ssl

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-mqtt-proof-"))
spec = importlib.util.spec_from_file_location(
    "mqtt_fixture", pathlib.Path(__file__).with_name("mqtt-fixture.py")
)
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)
hits = []
held = []
servers = []


def server(stall=False, tls=None, auth=None):
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    s.listen()
    servers.append(s)

    def serve():
        while True:
            try:
                c, _ = s.accept()
            except OSError:
                return
            hits.append(s.getsockname()[1])
            if stall:
                held.append(c)
            else:

                def handle(c):
                    try:
                        if tls:
                            c = tls.wrap_socket(c, server_side=True)
                        fixture.handle(c, auth)
                    except (ssl.SSLError, OSError):
                        c.close()

                threading.Thread(target=handle, args=(c,), daemon=True).start()

    threading.Thread(target=serve, daemon=True).start()
    return s.getsockname()[1]


keytool = str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/keytool")
store = root / "fixture.p12"
subprocess.run(
    [
        keytool,
        "-genkeypair",
        "-alias",
        "fixture",
        "-keyalg",
        "RSA",
        "-keysize",
        "2048",
        "-validity",
        "1",
        "-dname",
        "CN=localhost",
        "-ext",
        "SAN=dns:localhost",
        "-keystore",
        str(store),
        "-storetype",
        "PKCS12",
        "-storepass",
        "local-fixture-pass",
        "-keypass",
        "local-fixture-pass",
    ],
    check=True,
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)
pem = root / "fixture.pem"
subprocess.run(
    [
        "openssl",
        "pkcs12",
        "-in",
        str(store),
        "-out",
        str(pem),
        "-nodes",
        "-passin",
        "pass:local-fixture-pass",
    ],
    check=True,
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain(pem)
port = server()
stall = server(True)
tlsport = server(tls=ctx)
authport = server(auth=("fixture-user", "fixture-password"))
java = str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java")
process = subprocess.Popen(
    [
        java,
        "-Djavax.net.ssl.trustStore=" + str(store),
        "-Djavax.net.ssl.trustStorePassword=local-fixture-pass",
        "-jar",
        "java-backend/target/intend-runtime.jar",
    ],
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


def request(id="mqtt", body=None, **extra):
    r = dict(
        id=id,
        name="MQTT proof",
        collection="Fixture",
        protocol="mqtt",
        method="GET",
        url=f"tcp://127.0.0.1:{port}",
        body=json.dumps(body or {}),
        variables="{}",
        headers=[],
        params=[],
        captures=[],
        assertions=[],
        auth={"kind": "none", "secret": "", "username": ""},
    )
    r.update(extra)
    return r


results = {}
try:
    opened = command("load_workspace")
    token = opened["sessionToken"]
    env = opened["workspace"]["environments"][0]

    def start(r):
        return command("start_request", {"request": r, "environment": env}, token)

    def poll(id, condition):
        until = time.monotonic() + 8
        while True:
            state = command("poll_run", {"id": id}, token)
            if condition(state):
                return state
            assert time.monotonic() < until, state
            time.sleep(0.01)

    for config in [
        {"unknown": True},
        {"clientId": 17},
        {"subscriptions": [{"topic": "x/#/y"}]},
        {"keepAliveSeconds": 4294967306},
        {"subscriptions": [{"topic": "x", "qos": 4294967296}]},
        {"subscriptions": "x"},
    ]:
        before = len(hits)
        id = start(request(body=config))
        state = poll(id, lambda s: s["state"] not in ["running", "connecting"])
        assert state["state"] == "error" and len(hits) == before, (config, state, hits)
    results["invalidConfigBeforeNetwork"] = True
    id = start(request(body={"subscriptions": [{"topic": "fixture/#", "qos": 2}]}))
    poll(id, lambda s: len(s["events"]) >= 2)
    for qos in [0, 1, 2]:
        payload = "qos" + str(qos) + "雪"
        command(
            "send_message",
            {
                "id": id,
                "message": json.dumps(
                    {"topic": "fixture/topic", "payload": payload, "qos": qos}
                ),
            },
            token,
        )
        poll(
            id,
            lambda s: any(
                "> fixture/topic qos=" + str(qos) in e and payload in e
                for e in s["events"]
            ),
        )
    results["qos012WireAckAndEcho"] = True
    bad = command(
        "send_message",
        {"id": id, "message": '{"topic":"a/#","payload":"x"}'},
        token,
        True,
    )
    assert not bad["ok"]
    assert command("poll_run", {"id": id}, token)["state"] == "running"
    results["badPublishDoesNotKillSession"] = True
    t = time.monotonic()
    command("cancel_run", {"id": id}, token)
    assert time.monotonic() - t < 2
    reject = command(
        "send_message",
        {"id": id, "message": '{"topic":"a","payload":"after cancel"}'},
        token,
        True,
    )
    assert not reject["ok"]
    results["postCancelPublishRejected"] = True
    command(
        "set_secret", {"key": "request:auth:auth", "value": "fixture-password"}, token
    )
    authid = start(
        request(
            "auth",
            url=f"tcp://127.0.0.1:{authport}",
            body={"subscriptions": [{"topic": "fixture/#"}]},
            auth={"kind": "basic", "username": "fixture-user", "secret": ""},
        )
    )
    poll(authid, lambda s: len(s["events"]) >= 2)
    command("cancel_run", {"id": authid}, token)
    results["basicUsernamePasswordWireValidated"] = True
    tlsid = start(
        request(
            "tls",
            url=f"ssl://localhost:{tlsport}",
            body={"subscriptions": [{"topic": "fixture/#"}]},
        )
    )
    poll(tlsid, lambda s: len(s["events"]) >= 2)
    command("cancel_run", {"id": tlsid}, token)
    mismatch = start(request("tls-wrong-host", url=f"ssl://127.0.0.1:{tlsport}"))
    state = poll(mismatch, lambda s: s["state"] == "error")
    assert state["status"] == 0
    results["tlsTrustedLocalhostAndHostnameMismatchRejected"] = True
    id = start(request("stalled", url=f"tcp://127.0.0.1:{stall}"))
    until = time.monotonic() + 3
    while not held and time.monotonic() < until:
        time.sleep(0.01)
    assert held
    t = time.monotonic()
    command("cancel_run", {"id": id}, token)
    elapsed = time.monotonic() - t
    assert elapsed < 2, elapsed
    assert command("runtime_status", token=token)["activeRequests"] == 0
    results["stalledConnectCancelSeconds"] = round(elapsed, 3)
    for i in range(12):
        id = start(request("rapid"))
        command("cancel_run", {"id": id}, token)
    assert command("runtime_status", token=token)["activeRequests"] == 0
    results["rapidStartCancel12"] = True
    (root / "results.json").write_text(json.dumps(results, indent=2))
    print(root)
    print(json.dumps(results, indent=2))
finally:
    process.terminate()
    process.wait(timeout=5)
    for c in held:
        c.close()
    for s in servers:
        s.close()
