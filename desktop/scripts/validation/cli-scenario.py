"""Packaged-runtime dependency scenario proof. Disposable local data/server only."""

import pathlib, tempfile, subprocess, threading, http.server, json, os, xml.etree.ElementTree as ET

root = pathlib.Path(__file__).resolve().parents[2]
data = pathlib.Path(tempfile.mkdtemp(prefix="intend-cli-scenario-"))
hits = []


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        hits.append(self.path)
        self.send_response(503 if self.path == "/fail" else 200)
        self.end_headers()
        self.wfile.write(b'{"id":"PRIVATE_CAPTURE"}')

    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def req(i, path):
    return dict(
        id=i,
        name="PRIVATE_NAME",
        collection="Fixture",
        protocol="http",
        method="GET",
        url="http://127.0.0.1:%s%s" % (server.server_port, path),
        headers=[],
        params=[],
        body="",
        variables="{}",
        auth=dict(kind="none", username="", secret=""),
        assertions=[dict(target="status", operator="equals", expected="200")],
        captures=[],
        notes="",
    )


def node(i, next="", fail="", condition="always"):
    return dict(
        id=i,
        requestId=i,
        repeat=1,
        retries=0,
        delayMs=0,
        onSuccess=next,
        onFailure=fail,
        condition=dict(kind=condition),
    )


w = dict(
    version=1,
    name="Fixture",
    selectedEnvironment="local",
    requests=[
        req("create", "/create"),
        req("read", "/read"),
        req("fail", "/fail"),
        req("recover", "/recover"),
    ],
    environments=[dict(id="local", name="Local", values=[])],
)
w["requests"][0]["captures"] = [
    dict(key="ITEM", value="/id", enabled=True, secret=False)
]
w["requests"][1]["params"] = [
    dict(key="item", value="{{ITEM}}", enabled=True, secret=False)
]
p = dict(
    version=1,
    name="Dependency scenario",
    entry="create",
    maxSteps=10,
    nodes=[
        node("create", "read"),
        node("read", "fail"),
        node("fail", "", "recover"),
        node("recover", condition="previous-failed"),
    ],
)
(data / "workspace-v3.json").write_text(json.dumps(w))
(data / "workflow-scenario.json").write_text(json.dumps(p))
env = os.environ.copy()
env["INTEND_DATA"] = str(data)


def run(approve=True, extra=[], change=None):
    process = subprocess.Popen(
        [
            str(root / "java-backend/target/runtime/bin/java"),
            "-jar",
            str(root / "java-backend/target/intend-runtime.jar"),
            "cli",
            "scenario-run",
        ]
        + extra,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=env,
    )
    plan = ""
    for line in process.stderr:
        plan += line
        if line.startswith("Type APPROVE "):
            if change:
                change()
            process.stdin.write(
                (line.split(" on stdin")[0][5:] if approve else "cancel") + "\n"
            )
            process.stdin.flush()
            break
    out, err = process.communicate(timeout=20)
    return process.returncode, out, plan + err


try:
    code, out, plan = run(False)
    assert code == 3 and not hits and not out
    code, out, plan = run()
    report = json.loads(out)
    assert (
        code == 2
        and hits == ["/create", "/read?item=PRIVATE_CAPTURE", "/fail", "/recover"]
        and report["failed"] == 1
        and report["passed"] == 3
        and report["state"] == "complete"
    )
    assert all(
        x not in out
        for x in ["PRIVATE_NAME", "PRIVATE_CAPTURE", "http://", "requestId"]
    )
    code, out, plan = run(True, ["--format", "junit"])
    xml = ET.fromstring(out)
    assert code == 2 and xml.attrib["tests"] == "4" and xml.attrib["failures"] == "1"
    success = {**p, "nodes": [node("create", "read"), node("read")]}
    (data / "workflow-scenario.json").write_text(json.dumps(success))
    code, out, plan = run()
    assert code == 0 and json.loads(out)["passed"] == 2
    skip = {
        **success,
        "nodes": [node("create", "", "read", "previous-passed"), node("read")],
    }
    (data / "workflow-scenario.json").write_text(json.dumps(skip))
    code, out, plan = run()
    assert code == 2 and json.loads(out)["skipped"] == 1
    w["requests"][1]["params"] = []
    (data / "workspace-v3.json").write_text(json.dumps(w))
    code, out, plan = run()
    assert (
        code == 0 and json.loads(out)["skipped"] == 1 and json.loads(out)["passed"] == 1
    )
    (data / "workflow-scenario.json").write_text(json.dumps(p))
    before = len(hits)
    code, out, plan = run(
        True,
        change=lambda: (data / "workflow-scenario.json").write_text(
            json.dumps({**p, "name": "Changed"})
        ),
    )
    assert code != 0 and len(hits) == before and not out
    (data / "workflow-scenario.json").write_text(json.dumps(p))
    w["requests"][1]["useSessionCookies"] = True
    (data / "workspace-v3.json").write_text(json.dumps(w))
    code, out, plan = run()
    assert code != 0 and len(hits) == before and not out
    print(
        "PASS packaged scenario cancel/no traffic,exact saved plan,capture->dependency->failure/recovery,nonzero recovered failure,private JSON/JUnit,stale saved scenario and unsupported later node/no traffic"
    )
finally:
    server.shutdown()
    server.server_close()
