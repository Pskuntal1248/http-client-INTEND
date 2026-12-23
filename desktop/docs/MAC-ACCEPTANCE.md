# First native acceptance: Apple Silicon Mac

This acceptance path targets an M-series Mac; verify the actual target architecture before use. Target: `aarch64-apple-darwin`. No exact M-number is required to choose that CPU architecture.

This file is the next actual acceptance leg, not proof that the Mac app already runs. The script refuses other operating systems and Rosetta Node. It never publishes a release, creates a signing key, changes GitHub secrets or bypasses macOS security.

## Prerequisites on that Mac

- Xcode Command Line Tools. Check `xcode-select -p`. If absent, run `xcode-select --install` and finish Apple's installer. Full Xcode is not required for desktop-only Tauri.
- Native ARM64 Java17+ JDK with JAVA_HOME set to its installation, and native ARM64 Node.js22+ with npm, Rust stable with cargo/rustup on PATH. Follow the official installers rather than pasting credentials anywhere. After installing Rust, start a new terminal.
- Internet access to fetch locked npm/crate dependencies; enough free disk for the native Rust build. First build may take several minutes. No paid API is called.

## Run

In the existing repository desktop subdirectory,without creating a checkout or switching branches. Current low-memory and failure-evidence route is docs/NATIVE-ACCEPTANCE-HANDOFF.md with npm run native:acceptance;the older Mac-specific helper below remains an alternative:

```sh
npm run mac:acceptance
npm run mac:acceptance -- --build
```

The first command diagnoses prerequisites. The second installs the locked npm dependencies, runs core checks, installs the Apple Silicon Rust target if missing, and builds an ARM64 Java runtime bundle and attempts an actual native `.app` build. Run locally, not through a browser preview. Keep the terminal output if it fails. App location after a successful build:

`src-tauri/target/aarch64-apple-darwin/release/bundle/macos/INTEND.app`

Open the app from Finder after the build. If macOS blocks it, report the exact prompt. Do not disable Gatekeeper or strip quarantine as an automatic workaround. Developer-ID/notarized public distribution remains a separate gate. An ad-hoc/local development signature is not an identified, notarized publisher release.

## Runtime checklist, in order

- Window opens with original red logo/black background. Settings says Native desktop, not Local development preview.
- Create a local project and request; save, quit normally, reopen and verify both. Try unsaved edits before closing; if native close does not protect them, stop and report rather than assume browser beforeunload works on native.
- Against a disposable local/test service, GET and POST and GraphQL return actual body/headers/status. Check network error and Stop. Do not test mutations against production data.
- Try a controlled SSE/WebSocket endpoint, stop/disconnect, and verify no old run appears after switching projects.
- Try file attach and reviewed workspace export/import. Check native file-download handling; browser download success does not prove WKWebView behavior.
- Exercise new collection rename/collapse/delete and runner failure policy against fixtures.
- Use an approved real tool-capable local/provider model. Confirm inspect/lint/propose tool trace and review-only apply; no real request should be sent by the model.
- Do not call signed updates accepted yet. Missing signing configuration should explicitly show not activated. Follow RELEASE-AND-UPDATES.md for approved signing/draft publication and native N-to-N+1 acceptance.

## Optional CI route

The local `ci/desktop-check.yml` template can be installed and run only after the owner approves the exact repository change and workflow run. It builds artifacts, not releases. It is not enabled now. CI can establish native compile/package success but the actual Mac still needs the runtime checklist. Signed release publication has its own approval.

Sources: https://v2.tauri.app/start/prerequisites/ , https://v2.tauri.app/distribute/macos-application-bundle/ , https://v2.tauri.app/distribute/pipelines/github/
