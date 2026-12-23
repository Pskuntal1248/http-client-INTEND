"""Acceptance for the built target-platform runtime, not the installed system JDK."""

import os, pathlib, subprocess, sys

root = pathlib.Path(__file__).resolve().parents[2]
runtime = root / "java-backend/target/runtime"
java = runtime / "bin" / ("java.exe" if os.name == "nt" else "java")
if not java.is_file():
    raise SystemExit("Build npm run backend:bundle first")
modules = subprocess.check_output([str(java), "--list-modules"], text=True)
for module in [
    "java.logging",
    "java.naming",
    "java.net.http",
    "java.sql",
    "jdk.unsupported",
    "jdk.crypto.ec",
    "jdk.httpserver",
]:
    if not any(line.split("@")[0] == module for line in modules.splitlines()):
        raise SystemExit("Bundled module missing: " + module)
env = os.environ.copy()
env["JAVA_HOME"] = str(runtime)
# Existing isolated fixtures use JAVA_HOME for both gateway and Java peers.
for name in [
    "restored-grpc.mjs",
    "restored-grpc-stream.mjs",
    "restored-grpc-auth.mjs",
    "restored-graphql-query.mjs",
    "restored-contract-audit.mjs",
    "mcp-model-tool.mjs",
]:
    print("Bundled runtime workflow:", name, flush=True)
    subprocess.run(
        [sys.executable, str(root / "scripts/validation/run.py"), name],
        cwd=root,
        env=env,
        check=True,
    )
print(
    "Bundled runtime local workflows passed. Native app launch/install remains separate."
)
