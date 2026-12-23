"""Current cross-workflow loopback acceptance. Not native/provider/production acceptance."""

import pathlib, subprocess, os, sys, json, tempfile, time, hashlib, signal

root = pathlib.Path(__file__).resolve().parents[2]
if sys.argv[1:] not in ([], ["--prepared"]):
    raise SystemExit("Usage: current-acceptance.py [--prepared]")
if sys.platform != "linux":
    raise SystemExit(
        "Current browser fixture suite requires Linux and its local Chrome tooling;native acceptance remains separate"
    )
java = root / "java-backend/target/runtime/bin/java"
jar = root / "java-backend/target/intend-runtime.jar"
env = os.environ.copy()
env.update(
    INTEND_SKIP_MQTT_FIXTURE="1",
    INTEND_PRODUCTION_PREVIEW="1",
    INTEND_TEST_JAVA=str(java),
)
results = []
out = pathlib.Path(tempfile.mkdtemp(prefix="intend-current-acceptance-"))


def stage(name, cmd, timeout=180):
    print("Current acceptance:", name, flush=True)
    started = time.monotonic()
    process = subprocess.Popen(cmd, cwd=root, env=env, start_new_session=True)
    try:
        code = process.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=15)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()
        code = 124
    results.append(
        dict(
            stage=name,
            state="passed" if code == 0 else "failed",
            exit=code,
            elapsedSeconds=round(time.monotonic() - started, 2),
        )
    )
    summary = dict(
        format="intend-current-local-acceptance-v1",
        complete=False,
        preparation="caller-owned-not-run" if "--prepared" in sys.argv else "included",
        stages=results,
        notice="Controlled disposable loopback fixtures only. No native installation,real provider/model,deployed cloud/account,production load,signing/update or universal compatibility acceptance. Logs/screenshots may contain nonprivate fixture payloads;do not substitute user data.",
    )
    (out / "summary.json").write_text(json.dumps(summary, indent=2))
    print("Summary:", out / "summary.json", flush=True)
    if code:
        raise SystemExit(code)


if "--prepared" not in sys.argv:
    stage("frontend-unit", ["npm", "test", "--", "--run"])
    stage("frontend-production-build", ["npm", "run", "build"])
    stage(
        "java-tests-and-target-runtime",
        ["node", "scripts/java-backend.mjs", "--bundle"],
    )
else:
    print(
        "Prepared mode:unit/build/bundle stages NOT run or claimed. Caller owns preparation.",
        flush=True,
    )
for file in [java, jar, root / "dist/index.html"]:
    if not file.is_file():
        raise SystemExit("Missing preparation output:" + str(file))
modules = subprocess.check_output([str(java), "--list-modules"], text=True)
for module in [
    "java.logging",
    "java.net.http",
    "jdk.compiler",
    "jdk.crypto.ec",
    "jdk.httpserver",
]:
    if module not in [line.split("@")[0] for line in modules.splitlines()]:
        raise SystemExit("Missing bundled module:" + module)
print("Artifact SHA256:", hashlib.sha256(jar.read_bytes()).hexdigest(), flush=True)
for name in ["cli-collection.py", "cli-scenario.py", "cli-contracts.py"]:
    stage(name, [sys.executable, str(root / "scripts/validation" / name)], 60)
for name in [
    "har-import.mjs",
    "export-safety.mjs",
    "runner-contracts.mjs",
    "restored-workspace-packs.mjs",
    "restored-folder-lifecycle.mjs",
    "graph-scenario.mjs",
    "scenario-canvas.mjs",
    "scenario-typed.mjs",
    "scenario-library.mjs",
    "account-signin.mjs",
    "account-repository.mjs",
    "account-team.mjs",
    "java-source.mjs",
    "python-project.mjs",
    "source-registrations.mjs",
    "semantic-merge-managed.mjs",
    "git-merge-lifecycle.mjs",
    "private-reproduction.mjs",
    "mcp-model-tool.mjs",
]:
    stage(name, [sys.executable, str(root / "scripts/validation/run.py"), name], 90)
summary = json.loads((out / "summary.json").read_text())
summary["complete"] = True
(out / "summary.json").write_text(json.dumps(summary, indent=2))
print(
    "Current local cross-workflow suite passed. See explicit excluded gates in summary. No user data used.",
    flush=True,
)
