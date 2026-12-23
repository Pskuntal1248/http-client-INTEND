"""Packaged contract regression suite. Disposable loopback fixture only."""

import pathlib, tempfile, subprocess, threading, http.server, json, os, hashlib, xml.etree.ElementTree as ET

root = pathlib.Path(__file__).resolve().parents[2]
data = pathlib.Path(tempfile.mkdtemp(prefix="intend-cli-contracts-"))
hits = []


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        hits.append(self.path)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("X-Fixture", "present")
        self.end_headers()
        self.wfile.write(b'{"private":"PRIVATE_RESPONSE"}')

    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def request(i):
    return dict(
        id=i,
        name="PRIVATE_NAME",
        collection="Contracts",
        protocol="http",
        method="GET",
        url="http://127.0.0.1:%s/fixture" % server.server_port,
        headers=[],
        params=[],
        body="",
        variables="{}",
        auth=dict(kind="none", username="", secret=""),
        assertions=[],
        captures=[],
        notes="",
    )


w = dict(
    version=1,
    name="Fixture",
    selectedEnvironment="local",
    requests=[request("first"), request("second")],
    environments=[dict(id="local", name="Local", values=[])],
)
(data / "workspace-v3.json").write_text(json.dumps(w))
(data / "contracts").mkdir()
env = os.environ.copy()
env["INTEND_DATA"] = str(data)


def save(i, schema):
    spec = dict(
        openapi="3.1.0",
        paths={
            "/fixture": {
                "get": {
                    "responses": {
                        "200": dict(
                            headers={
                                "X-Fixture": dict(
                                    required=True, schema=dict(type="string")
                                )
                            },
                            content={"application/json": dict(schema=schema)},
                        )
                    }
                }
            }
        },
    )
    path = data / "contracts" / (hashlib.sha256(i.encode()).hexdigest() + ".json")
    path.write_text(
        json.dumps(
            dict(requestId=i, text=json.dumps(spec), path="/fixture", method="get")
        )
    )
    return path


def run(extra=[], approve=True, change=None):
    p = subprocess.Popen(
        [
            str(root / "java-backend/target/runtime/bin/java"),
            "-jar",
            str(root / "java-backend/target/intend-runtime.jar"),
            "cli",
            "collection-run",
            "--collection",
            "Contracts",
            "--contracts",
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
            if change:
                change()
            p.stdin.write(
                (line.split(" on stdin")[0][5:] if approve else "cancel") + "\n"
            )
            p.stdin.flush()
            break
    out, err = p.communicate(timeout=20)
    return p.returncode, out, plan + err


try:
    save("first", dict(type="array"))
    save("second", dict(type="object"))
    code, out, plan = run(approve=False)
    assert code == 3 and not hits and not out
    code, out, plan = run()
    r = json.loads(out)
    assert (
        code == 2
        and len(hits) == 1
        and r["failed"] == 1
        and r["skipped"] == 1
        and r["steps"][0]["status"] == 200
        and r["steps"][0]["contract"]["body"] == "violated"
    )
    assert all(
        x not in out
        for x in ["PRIVATE_NAME", "PRIVATE_RESPONSE", "/fixture", "http://", "openapi"]
    )
    code, out, plan = run(["--continue-on-failure", "--format", "junit"])
    xml = ET.fromstring(out)
    assert (
        code == 2
        and len(hits) == 3
        and xml.attrib["failures"] == "1"
        and xml.attrib["skipped"] == "0"
    )
    save("first", dict(type="object"))
    code, out, plan = run()
    assert code == 0 and json.loads(out)["passed"] == 2
    save("first", dict(type="object", unknownKeyword=True))
    code, out, plan = run()
    assert (
        code == 2 and json.loads(out)["steps"][0]["contract"]["state"] == "incomplete"
    )
    before = len(hits)
    save("first", dict(type="object"))
    code, out, plan = run(change=lambda: save("second", dict(type="array")))
    assert code != 0 and len(hits) == before and not out
    save("second", dict(type="object")).unlink()
    code, out, plan = run()
    assert code != 0 and len(hits) == before and not out
    print(
        "PASS packaged contracts:cancel/no traffic,200-schema violation failfast,continue/JUnit,pure pass,incomplete refuses pass,changed contract and missing later association no traffic,private metadata reports"
    )
finally:
    server.shutdown()
    server.server_close()
