"""Representative current seven-area loopback proof. Requires explicit fresh preparation."""

import pathlib, subprocess, os, sys, json, tempfile, time

root = pathlib.Path(__file__).resolve().parents[2]
if sys.argv[1:] != ["--prepared"]:
    raise SystemExit(
        "Usage: python3 scripts/validation/seven-area-acceptance.py --prepared. Run frontend tests/build and Java package/bundle first. No freshness is inferred."
    )
if sys.platform != "linux":
    raise SystemExit("Linux fixture tooling only,not native target acceptance.")
env = os.environ.copy()
env.update(
    INTEND_SKIP_MQTT_FIXTURE="1",
    INTEND_PRODUCTION_PREVIEW="1",
    INTEND_TEST_JAVA=str(root / "java-backend/target/runtime/bin/java"),
)
for path in [
    root / "dist/index.html",
    root / "java-backend/target/intend-runtime.jar",
    pathlib.Path(env["INTEND_TEST_JAVA"]),
]:
    if not path.is_file():
        raise SystemExit("Missing prepared output:" + str(path))
out = pathlib.Path(tempfile.mkdtemp(prefix="intend-seven-area-"))
rows = []
for area, test in [
    ("OpenAPI intelligence", "restored-contract-request.mjs"),
    ("Visual testing", "runner-contracts.mjs"),
    ("AI debugging", "python-project.mjs"),
    ("Git collections", "semantic-merge-managed.mjs"),
    ("Visual workflow", "scenario-typed.mjs"),
    ("Performance", "benchmark-thresholds.mjs"),
    ("Security", "security-content.mjs"),
]:
    print("AREA", area, flush=True)
    t = time.monotonic()
    r = subprocess.run(
        [sys.executable, "scripts/validation/run.py", test], cwd=root, env=env
    )
    rows.append(
        {
            "area": area,
            "fixture": test,
            "exit": r.returncode,
            "seconds": round(time.monotonic() - t, 2),
        }
    )
    (out / "summary.json").write_text(
        json.dumps(
            {
                "complete": len(rows) == 7 and all(x["exit"] == 0 for x in rows),
                "preparation": "caller-owned-not-run",
                "areas": rows,
                "scope": "Representative seven-area production-preview loopback fixtures only,not exhaustive/native/provider/production acceptance.",
            },
            indent=2,
        )
    )
    print("SUMMARY", out / "summary.json", flush=True)
    if r.returncode:
        raise SystemExit(r.returncode)
