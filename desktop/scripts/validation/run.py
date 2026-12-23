import subprocess, os, time, json, secrets, pathlib, signal
import tempfile, sys

root = pathlib.Path(__file__).resolve().parents[2]
output = pathlib.Path(tempfile.mkdtemp(prefix="intend-validation-"))
data = output / "data"
data.mkdir()
print("Validation evidence:", output, flush=True)


def req(id, name, method, url, collection="Project API", protocol="http", body=""):
    return dict(
        id=id,
        name=name,
        method=method,
        url=url,
        collection=collection,
        protocol=protocol,
        headers=[],
        params=[],
        body=body,
        variables="{}",
        auth=dict(kind="none", username="", secret=""),
        assertions=[dict(target="status", operator="equals", expected="200")],
        captures=[],
        notes="Local fixture request. Not user data.",
    )


w = dict(
    version=1,
    name="INTEND Development",
    selectedEnvironment="local",
    environments=[
        dict(
            id="local",
            name="Local fixture",
            values=[
                dict(
                    key="BASE_URL",
                    value="http://127.0.0.1:4320",
                    enabled=True,
                    secret=False,
                )
            ],
        )
    ],
    requests=[
        req("list", "List projects", "GET", "{{BASE_URL}}/projects"),
        req(
            "create",
            "Create a project",
            "POST",
            "{{BASE_URL}}/projects",
            body='{"name":"My project"}',
        ),
        req(
            "gql",
            "Explore GraphQL",
            "POST",
            "{{BASE_URL}}/graphql",
            protocol="graphql",
            body="query { projects { id name } }",
        ),
        req(
            "ws",
            "Live notifications",
            "GET",
            "ws://127.0.0.1:4320/ws",
            collection="Realtime",
            protocol="websocket",
        ),
        req(
            "events",
            "Project events",
            "GET",
            "{{BASE_URL}}/events",
            collection="Realtime",
            protocol="sse",
        ),
    ],
)
if len(sys.argv) > 1 and sys.argv[1] in [
    "restored-runner-selection.mjs",
    "restored-runner-save.mjs",
    "restored-runner-repeat.mjs",
    "restored-runner-condition.mjs",
    "restored-runner-plan.mjs",
    "restored-contract-audit.mjs",
]:
    w["requests"][1]["collection"] = "Other folder"
    w["requests"][1]["method"] = "GET"
    w["requests"][1]["body"] = ""
if len(sys.argv) > 1 and sys.argv[1] in [
    "restored-folder-variables.mjs",
    "restored-folder-snapshot.mjs",
    "restored-folder-subtree.mjs",
    "restored-folder-lifecycle.mjs",
]:
    w["requests"][0]["collection"] = "A/B"
    w["requests"][0]["url"] = "http://127.0.0.1:4320/echo-query?name={{name}}"
    w["requests"][1]["collection"] = "A"
if len(sys.argv) > 1 and sys.argv[1] in ["graph-scenario.mjs", "scenario-canvas.mjs"]:
    w["requests"][0]["url"] = "http://127.0.0.1:4320/projects"
    w["requests"][1]["url"] = "http://127.0.0.1:4320/projects"
    w["requests"][1]["method"] = "GET"
    w["requests"][1]["body"] = ""
if len(sys.argv) > 1 and sys.argv[1] == "scenario-typed.mjs":
    w["requests"] = [
        req("login", "Login", "POST", "http://127.0.0.1:4320/typed-login", body="{}"),
        req(
            "create",
            "Create order",
            "POST",
            "http://127.0.0.1:4320/typed-orders",
            body="{}",
        ),
        req(
            "poll", "Read order", "GET", "http://127.0.0.1:4320/typed-orders/{orderId}"
        ),
    ]
(data / "workspace-v3.json").write_text(json.dumps(w))
env = os.environ.copy()
env["INTEND_DEV_TOKEN"] = secrets.token_hex(24)
env["INTEND_DATA"] = str(data)
env["INTEND_TEST_OUTPUT"] = str(output)
procs = []
tls_test = len(sys.argv) > 1 and sys.argv[1] == "restored-client-certificate.mjs"
if tls_test:
    subprocess.run(
        [
            str(pathlib.Path(env["JAVA_HOME"]) / "bin/keytool"),
            "-genkeypair",
            "-alias",
            "fixture",
            "-dname",
            "CN=localhost",
            "-ext",
            "SAN=IP:127.0.0.1,DNS:localhost",
            "-keyalg",
            "RSA",
            "-validity",
            "30",
            "-keystore",
            str(output / "fixture.p12"),
            "-storetype",
            "PKCS12",
            "-storepass",
            "fixture-password",
            "-keypass",
            "fixture-password",
        ],
        check=True,
        capture_output=True,
    )
    # Test-only truststore,never installed globally or shipped as production trust.
    env["JAVA_TOOL_OPTIONS"] = (
        "-Djavax.net.ssl.trustStore="
        + str(output / "fixture.p12")
        + " -Djavax.net.ssl.trustStorePassword=fixture-password"
    )


def terminate(signum, frame):
    raise SystemExit(128 + signum)


signal.signal(signal.SIGTERM, terminate)
try:
    if len(sys.argv) > 1 and sys.argv[1] in [
        "account-signin.mjs",
        "account-repository.mjs",
        "account-team.mjs",
    ]:
        env["INTEND_ACCOUNT_SERVICE"] = "http://127.0.0.1:4330"
        log = open(output / "accounts.log", "w")
        procs.append(
            subprocess.Popen(
                ["node", str(root / "scripts/validation/accounts-fixture.cjs")],
                cwd=root,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        )
    if len(sys.argv) > 1 and sys.argv[1] == "socketio.mjs":
        log = open(output / "socketio.log", "w")
        procs.append(
            subprocess.Popen(
                ["node", str(root / "scripts/validation/socketio-fixture.cjs")],
                cwd=root,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        )
    for args, name in [
        (
            [
                env.get(
                    "INTEND_TEST_JAVA",
                    (
                        str(
                            pathlib.Path(env["JAVA_HOME"])
                            / "bin"
                            / ("java.exe" if os.name == "nt" else "java")
                        )
                        if env.get("JAVA_HOME")
                        else "java"
                    ),
                ),
                "-jar",
                str(root / "java-backend/target/intend-runtime.jar"),
                "gateway",
            ],
            "gateway",
        ),
        (
            (
                [
                    "npx",
                    "vite",
                    "preview",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    "1420",
                    "--strictPort",
                ]
                if env.get("INTEND_PRODUCTION_PREVIEW")
                else ["npm", "run", "dev"]
            ),
            "vite",
        ),
        (
            [sys.executable, str(root / "scripts/validation/fixture-server.py")],
            "fixture",
        ),
        ([sys.executable, str(root / "scripts/validation/mqtt-fixture.py")], "mqtt"),
    ]:
        if name == "mqtt" and env.get("INTEND_SKIP_MQTT_FIXTURE") == "1":
            continue
        log = open(output / (name + ".log"), "w")
        procs.append(
            subprocess.Popen(
                args,
                cwd=root,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        )
    if len(sys.argv) > 1 and sys.argv[1] in [
        "grpc.mjs",
        "grpc-descriptor-race.mjs",
        "grpc-request-batch.mjs",
        "grpc-interactive.mjs",
        "grpc-any.mjs",
        "grpc-binary-metadata.mjs",
        "grpc-response-metadata.mjs",
        "grpc-status-assertions.mjs",
        "grpc-metadata-assertions.mjs",
        "grpc-message-assertions.mjs",
    ]:
        env["INTEND_GRPC_DESCRIPTOR"] = str(output / "grpc-descriptor.txt")
        log = open(output / "grpc-session-fixture.log", "w")
        procs.append(
            subprocess.Popen(
                [
                    str(pathlib.Path(env["JAVA_HOME"]) / "bin/java"),
                    "-cp",
                    str(root / "java-backend/target/test-classes")
                    + ":"
                    + str(root / "java-backend/target/intend-runtime.jar"),
                    "com.intend.runtime.GrpcSessionFixture",
                    env["INTEND_GRPC_DESCRIPTOR"],
                ],
                cwd=root,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        )
    if len(sys.argv) > 1 and sys.argv[1] in [
        "grpc-reflection.mjs",
        "grpc-reflection-alpha.mjs",
    ]:
        log = open(output / "grpc-reflection-fixture.log", "w")
        procs.append(
            subprocess.Popen(
                [
                    str(pathlib.Path(env["JAVA_HOME"]) / "bin/java"),
                    "-cp",
                    str(root / "java-backend/target/test-classes")
                    + ":"
                    + str(root / "java-backend/target/intend-runtime.jar"),
                    "com.intend.runtime.GrpcReflectionFixture",
                ]
                + (["alpha"] if sys.argv[1] == "grpc-reflection-alpha.mjs" else []),
                cwd=root,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        )
    if len(sys.argv) > 1 and sys.argv[1] in [
        "restored-grpc.mjs",
        "restored-grpc-stream.mjs",
        "restored-grpc-auth.mjs",
        "grpc-documentation.mjs",
    ]:
        log = open(output / "grpc-fixture.log", "w")
        procs.append(
            subprocess.Popen(
                [
                    str(pathlib.Path(env["JAVA_HOME"]) / "bin/java"),
                    "-cp",
                    str(root / "java-backend/target/test-classes")
                    + ":"
                    + str(root / "java-backend/target/intend-runtime.jar"),
                    "com.intend.runtime.GrpcFixture",
                ],
                cwd=root,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        )
    if len(sys.argv) > 1 and sys.argv[1] == "grpc-batch.mjs":
        log = open(output / "grpc-batch.log", "w")
        procs.append(
            subprocess.Popen(
                [
                    str(pathlib.Path(env["JAVA_HOME"]) / "bin/java"),
                    "-cp",
                    str(root / "java-backend/target/test-classes")
                    + ":"
                    + str(root / "java-backend/target/intend-runtime.jar"),
                    "com.intend.runtime.GrpcBatchFixture",
                ],
                cwd=root,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        )
    if tls_test:
        log = open(output / "tls-fixture.log", "w")
        procs.append(
            subprocess.Popen(
                [
                    str(pathlib.Path(env["JAVA_HOME"]) / "bin/java"),
                    "-cp",
                    str(root / "java-backend/target/test-classes")
                    + ":"
                    + str(root / "java-backend/target/intend-runtime.jar"),
                    "com.intend.runtime.TlsFixture",
                ],
                cwd=root,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        )
    time.sleep(3)
    for process in procs:
        if process.poll() is not None:
            raise RuntimeError(
                "Fixture child exited before browser test. Inspect gateway/vite/fixture logs in "
                + str(output)
            )
    subprocess.run(
        [
            "node",
            str(
                root
                / "scripts/validation"
                / (sys.argv[1] if len(sys.argv) > 1 else "interaction.mjs")
            ),
        ],
        env=env,
        check=True,
        timeout=60,
    )
finally:
    for p in procs:
        try:
            os.killpg(p.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    for p in procs:
        p.wait(timeout=10)
