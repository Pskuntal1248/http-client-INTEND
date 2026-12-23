"""Packaged-runtime process proof. Disposable loopback server/data only."""

import pathlib, tempfile, subprocess, threading, http.server, json, os, sys, re, xml.etree.ElementTree as ET

root = pathlib.Path(__file__).resolve().parents[2]
data = pathlib.Path(tempfile.mkdtemp(prefix="intend-cli-collection-"))
hits = []


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        hits.append(self.path)
        self.send_response(500 if self.path == "/fail" else 200)
        self.end_headers()
        self.wfile.write(b"PRIVATE_RESPONSE")

    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def req(i, path):
    return dict(
        id=str(i),
        name="PRIVATE_NAME",
        collection="Exact collection",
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


w = dict(
    version=1,
    name="Fixture",
    selectedEnvironment="local",
    requests=[req(1, "/ok"), req(2, "/fail"), req(3, "/last")],
    environments=[dict(id="local", name="Local", values=[])],
)
(data / "workspace-v3.json").write_text(json.dumps(w))
env = os.environ.copy()
env["INTEND_DATA"] = str(data)
java = root / "java-backend/target/runtime/bin/java"
jar = root / "java-backend/target/intend-runtime.jar"


def run(approval=True, extra=[]):
    p = subprocess.Popen(
        [
            str(java),
            "-jar",
            str(jar),
            "cli",
            "collection-run",
            "--collection",
            "Exact collection",
        ]
        + extra,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=env,
    )
    plan = ""
    for line in p.stderr:
        plan += line
        if line.startswith("Type APPROVE "):
            token = line.split(" on stdin")[0][5:]
            p.stdin.write((token if approval else "cancel") + "\n")
            p.stdin.flush()
            break
    out, err = p.communicate(timeout=20)
    return p.returncode, out, plan + err


try:
    code, out, plan = run(False)
    assert code == 3 and not hits and not out
    code, out, plan = run()
    report = json.loads(out)
    assert (
        code == 2
        and len(hits) == 2
        and report["passed"] == 1
        and report["failed"] == 1
        and report["skipped"] == 1
    )
    assert (
        "PRIVATE_NAME" not in out
        and "PRIVATE_RESPONSE" not in out
        and "http://" not in out
    )
    code, out, plan = run(True, ["--continue-on-failure", "--format", "junit"])
    xml = ET.fromstring(out)
    assert (
        code == 2
        and len(hits) == 5
        and xml.attrib["tests"] == "3"
        and xml.attrib["failures"] == "1"
        and xml.attrib["skipped"] == "0"
    )
    assert "PRIVATE_RESPONSE" not in out and "PRIVATE_NAME" not in out
    print(
        "PASS packaged CLI cancellation no traffic,exact plan approval,fail-fast skip,continue policy,metadata-only JSON/JUnit,nonzero failures"
    )
finally:
    server.shutdown()
    server.server_close()
