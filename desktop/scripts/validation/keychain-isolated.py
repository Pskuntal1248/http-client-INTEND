"""Reproduce fixture-only Linux keychain checks. Requires dbus-run-session and gnome-keyring-daemon.
Creates a temporary HOME and owned session bus, never uses an existing account keychain.
Usage: python3 scripts/validation/keychain-isolated.py [keychain-auth.mjs]
"""

import tempfile, pathlib, subprocess, os, sys

if os.environ.get("INTEND_ISOLATED_KEYCHAIN") == "1":
    daemon = subprocess.Popen(
        ["gnome-keyring-daemon", "--foreground", "--unlock", "--components=secrets"],
        stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    daemon.stdin.write(b"fixture-only")
    daemon.stdin.close()
    try:
        import time

        time.sleep(0.5)
        args = (
            [sys.executable, "scripts/validation/run.py", sys.argv[1]]
            if len(sys.argv) > 1
            else [sys.executable, "scripts/validation/keychain-proof.py"]
        )
        result = subprocess.run(args)
        sys.exit(result.returncode)
    finally:
        daemon.terminate()
        daemon.wait(timeout=5)
else:
    home = pathlib.Path(tempfile.mkdtemp(prefix="intend-isolated-keychain-"))
    wrapper = home / "dbus-path"
    wrapper.write_text(
        '#!/bin/sh\nexec /usr/bin/dbus-daemon --address=unix:path="$HOME/bus" "$@"\n'
    )
    wrapper.chmod(0o700)
    env = {
        **os.environ,
        "HOME": str(home),
        "INTEND_ISOLATED_KEYCHAIN": "1",
        "PLAYWRIGHT_BROWSERS_PATH": os.environ.get(
            "PLAYWRIGHT_BROWSERS_PATH",
            str(pathlib.Path.home() / ".cache/ms-playwright"),
        ),
    }
    # Java's native UNIX socket provider needs filesystem, not Linux abstract, bus addresses.
    raise SystemExit(
        subprocess.run(
            [
                "dbus-run-session",
                "--dbus-daemon=" + str(wrapper),
                "--",
                sys.executable,
                __file__,
                *sys.argv[1:],
            ],
            env=env,
        ).returncode
    )
