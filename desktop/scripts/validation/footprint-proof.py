"""Linux Java-process measurement, not native app acceptance. Cold means newly launched, not disk-cache-cleared."""

import os, pathlib, json, subprocess, tempfile, time, socket, threading, importlib.util, zipfile

root = pathlib.Path(tempfile.mkdtemp(prefix="intend-footprint-"))
java = str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java")
current = pathlib.Path("java-backend/target/intend-runtime.jar").resolve()
baseline = pathlib.Path(
    "/tmp/intend-clean-check-q9ikk31v/desktop/java-backend/target/intend-runtime.jar"
)
descriptor = root / "descriptor.txt"
fixture = subprocess.Popen(
    [
        java,
        "-cp",
        "java-backend/target/test-classes:" + str(current),
        "com.intend.runtime.GrpcFixture",
        str(descriptor),
    ],
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)
spec = importlib.util.spec_from_file_location(
    "fixture", pathlib.Path(__file__).with_name("mqtt-fixture.py")
)
mqtt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mqtt)
threading.Thread(target=mqtt.serve, daemon=True).start()
time.sleep(1)


def memory(p):
    d = {}
    for line in pathlib.Path(f"/proc/{p.pid}/status").read_text().splitlines():
        if line.startswith(("VmRSS:", "VmHWM:", "Threads:")):
            k, v, *_ = line.split()
            d[k.rstrip(":")] = int(v)
    return d


def measure(jar, name):
    p = subprocess.Popen(
        [java, "-jar", str(jar)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
        env={**os.environ, "INTEND_DATA": str(root / name)},
    )
    counter = 0

    def cmd(command, args=None, token=None):
        nonlocal counter
        counter += 1
        p.stdin.write(
            json.dumps(
                {
                    "id": counter,
                    "command": command,
                    "args": args or {},
                    "sessionToken": token,
                }
            )
            + "\n"
        )
        p.stdin.flush()
        r = json.loads(p.stdout.readline())
        assert r["ok"], r
        return r.get("value")

    t = time.monotonic()
    loaded = cmd("load_workspace")
    launch = time.monotonic() - t
    token = loaded["sessionToken"]
    env = loaded["workspace"]["environments"][0]
    time.sleep(1)
    res = {
        "startupToLoadWorkspaceMs": round(launch * 1000),
        "idle": memory(p),
        "jarBytes": jar.stat().st_size,
    }

    def req(protocol, url, body):
        return dict(
            id="fixture",
            name="Fixture",
            collection="Fixture",
            protocol=protocol,
            method="GET",
            url=url,
            body=json.dumps(body),
            variables="{}",
            headers=[],
            params=[],
            captures=[],
            assertions=[],
            notes="",
            auth={"kind": "none", "username": "", "secret": ""},
        )

    if name == "current":
        r = req(
            "grpc",
            "grpc://127.0.0.1:4322",
            {
                "descriptorSet": descriptor.read_text(),
                "service": "fixture.Echo",
                "method": "Unary",
                "message": {"text": "footprint"},
            },
        )
        id = cmd("start_request", {"request": r, "environment": env}, token)
        for _ in range(100):
            s = cmd("poll_run", {"id": id}, token)
            if s["state"] not in ["connecting", "running"]:
                break
            time.sleep(0.02)
        assert s["state"] == "complete", s
        res["afterGrpc"] = memory(p)
        r = req(
            "mqtt", "tcp://127.0.0.1:4321", {"subscriptions": [{"topic": "fixture/#"}]}
        )
        id = cmd("start_request", {"request": r, "environment": env}, token)
        time.sleep(0.4)
        cmd("cancel_run", {"id": id}, token)
        time.sleep(1)
        res["afterGrpcMqttCancelled"] = memory(p)
        cmd("clear_session", token=token)
        time.sleep(2)
        res["afterClearIdle"] = memory(p)
    p.terminate()
    p.wait(timeout=5)
    return res


try:
    results = {
        "scope": "Linux Java backend only; full native app startup/renderer memory remains unverified",
        "baselineJar": str(baseline),
        "baseline": measure(baseline, "baseline"),
        "current": measure(current, "current"),
    }
    results["jarDeltaBytes"] = (
        results["current"]["jarBytes"] - results["baseline"]["jarBytes"]
    )
    (root / "results.json").write_text(json.dumps(results, indent=2))
    print(root)
    print(json.dumps(results, indent=2))
finally:
    fixture.terminate()
    fixture.wait(timeout=5)
