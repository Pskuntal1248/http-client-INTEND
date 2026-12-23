# User-owned Linux, macOS and Windows builds

The user is handling builds for all three operating systems. This checkpoint supplies source and build checks, not tested native installers. Use the existing repository and desktop subdirectory. Do not create a second checkout,new branch or switch branches for acceptance. Preserve unrelated edits and make a private backup before applying source updates. Existing .intend data is not migrated automatically; make a private backup before testing a new native build.

For the current low-memory MacAppleSilicon/Windows11noWSL handoff,start with NATIVE-ACCEPTANCE-HANDOFF.md and npm run native:acceptance. Older generic build commands below remain alternatives,not already verified native acceptance.

## Common prerequisites

Node.js22+, Java17+ JDK with JAVA_HOME, and Rust stable/cargo on PATH. Build on the target operating system, not a cross-compile shortcut. Open a terminal in `desktop`, then run:

```sh
npm run native:build
```

This installs the locked npm dependencies, runs current frontend tests, production frontend build, Java tests and native child-process bridge tests, builds the target-platform bundled Java runtime, then calls Tauri's native build. It does not publish, push, enable Actions, create signing keys or activate an updater. Native test results depend on your machine and are not claimed in advance. Build output is under `src-tauri/target/release/bundle`, or `src-tauri/target/aarch64-apple-darwin/release/bundle` for the selected M-chip target.

For development without packaging: `npm ci` followed by `npm run desktop:dev`.

## macOS, Apple Silicon first

Xcode Command Line Tools: check `xcode-select -p`; if missing, `xcode-select --install` and finish Apple's installer. Use ARM64 Node/Rust, not a Rosetta terminal. `npm run mac:acceptance` diagnoses tools; `npm run mac:acceptance -- --build` builds the ARM64 .app specifically. See MAC-ACCEPTANCE.md. The generic native:build script explicitly targets aarch64-apple-darwin on ARM64 macOS.

Public identified/notarized distribution requires Apple signing/notarization setup. A local build/ad-hoc signature is not that. If macOS blocks launch, preserve the exact prompt rather than disabling Gatekeeper as a default fix.

## Linux

Use the official prerequisites for your distribution. On Ubuntu/Debian the documented Tauri2 package set includes WebKitGTK4.1 development headers, compiler/build tools, OpenSSL development headers, librsvg, libxdo, appindicator development headers and patchelf. The included CI template uses Ubuntu24.04 and an explicit apt package list; do not paste that list into Fedora/Arch unchanged.

WebKitGTK runtime libraries alone are not enough. A missing glib-2.0.pc/GTK pkg-config error means development packages are absent. AppImage/DEB/RPM support depends on the chosen platform and bundler setup. Run and test on the distro you intend to support.

## Windows

Install Microsoft C++ Build Tools with Desktop development with C++, WebView2, Node and Rust's native MSVC toolchain. Build in a normal terminal with those tools on PATH. MinGW cross compilation is not a substitute for a verified native MSVC/WebView2 build. Tauri may fetch packaging tools during bundling. Windows code signing/SmartScreen trust is separate and not configured here.

## Acceptance after each native build

1. Launch actual app. Verify native title/settings and readable black/red UI.
2. Save project/request, restart, reload; verify unsaved-close behavior rather than assuming browser beforeunload protects native windows.
3. Controlled HTTP/GraphQL/stream sessions, cancel/error paths, file attach/download dialogs and project switching. No production mutations for smoke testing.
4. Collection operations, response search/raw/pretty/download and runner failure/report flow.
5. Real approved tool-capable model. Fixture passes do not prove real-model quality.
6. Signed updater remains inactive without approved key+HTTPS manifest. Follow RELEASE-AND-UPDATES.md for actual N-to-N+1 test. Old Java installers cannot use this Tauri updater as an in-place migration.

The artifact-only manual CI template is in ci/desktop-check.yml and is not installed/enabled. The preserved original root workflow can publish the old Java app; do not trigger it expecting Tauri builds. No Actions runs were authorized or started in this work.

Official sources: https://v2.tauri.app/start/prerequisites/ , https://v2.tauri.app/distribute/ , https://v2.tauri.app/distribute/pipelines/github/

## Bundled runtime acceptance, restored build

The jlink module list now includes the transitive modules reported by jdeps for the actual shaded JAR plus EC TLS support. This fixes a reproduced bundled-runtime gRPC failure caused by missing java.logging. System-JDK tests alone did not catch it. After `npm run backend:bundle`, run `python3 scripts/validation/bundled-runtime.py` for isolated packaged-Java gRPC unary/stream/bearer, GraphQL query, contract audit and MCP-model review workflows. These fixtures do not contact external providers. Their browser runner currently needs the documented local test browser tooling.

Current Linux acceptance:217Java tests,99frontend tests/build,3Rust no-desktop bridge tests with both full JDK and bundled Java; bundled Java gRPC unary/stream/bearer,GraphQL query,contract audit and MCP-model flows pass. GTK3/WebKitGTK4.1 development packages are absent on this host, so no native Linux app/installer launch is claimed. macOS/Windows, signing/updater, OS keychain and real external providers remain unverified. The bundled runtime is target-platform build output, not included as a portable cross-platform runtime in this source ZIP.
