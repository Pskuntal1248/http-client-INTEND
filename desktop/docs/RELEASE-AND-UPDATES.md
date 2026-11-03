# Signed release and update path

Status: native updater source is integrated but **not activated or native-tested**. Do not equate this with a working published update service.

## What exists

- Settings offers a manual Check for updates control. Browser preview explicitly says native-only, with no download/install side effects.
- Native app uses Tauri's updater with a build-time public key and endpoint. Nothing in request bodies/imported workspaces can choose an updater endpoint or key.
- No build-time key/endpoint means "not activated", not a dummy URL or unsigned fallback.
- Check stores the found update in native memory, installation requires the same reviewed version, explicit confirmation, saved edits and idle sessions.
- Tauri verifies the artifact signature before installation. HTTPS is mandatory in our configuration. No automatic background update checks, silent installs or account requirement.
- `ci/desktop-check.yml` is an artifact-only manual workflow template. It is deliberately not installed/enabled in .github/workflows. It tests core and attempts native bundles on Linux/macOS/Windows. It has not run.
- Original upstream `.github/workflows/package.yml` is preserved unchanged: Java17/jpackage installers and an actual public release job, not the Tauri product. Do not trigger it expecting Tauri updates.

## Activation inputs and ordered acceptance

1. Choose first target OS/architecture and stable product version. The initial new Tauri build is a separate install from the old Java app, not an in-place old-Java updater. Migration is reviewed copying only.
2. Approve signing-key generation/storage and repository secret changes. Generate the updater key on the owner's controlled machine, back it up securely. Private key and password belong only in secure secret storage, never chat or a source file. The public key can be bundled. No key was generated in this work.
3. Choose approved release channel/location, for example reviewed GitHub release assets. Do not activate the old Java workflow or invent a latest.json URL. Verify actual published asset URLs before embedding.
4. Set build environment `INTEND_UPDATE_PUBLIC_KEY` and `INTEND_UPDATE_ENDPOINT` to the real base64 Tauri public key and HTTPS manifest URL. Set a stable version in tauri.conf.json/package.json/Cargo.toml. Run `node scripts/check-release-config.mjs`.
5. Enable `bundle.createUpdaterArtifacts: true` in the reviewed release build configuration. Set `TAURI_SIGNING_PRIVATE_KEY` and optional `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` only in approved secure build environment. OS signing/notarization is separate: macOS certificate/notary setup and Windows signing choice require decisions. Without them, OS trust prompts and distribution restrictions remain.
6. Review/install the artifact-only CI template, push only with approval, run it, and inspect target-platform build results. Do not publish on successful compile alone. Smoke-test actual native launch, HTTP/GraphQL/stream/cancel, upload/download dialogs, save/restart, app-close dirty behavior and a real approved model.
7. Prepare draft release assets plus signatures and latest.json for each built target. Tauri's official action can generate the manifest, but publication workflow must be explicitly reviewed/approved. A release URL must point at actual immutable compatible bundles and signature strings. Never use an unsigned installer as an updater fallback.
8. On each target, install version N and update to N+1: check available, notes/version shown, reject a tampered signature, cancel before install, preserve workspace/secrets policy, install verified update, reopen and verify new version and saved data. Test no-update, offline,404,wrong target and partial download failures. Only then mark update end-to-end accepted.
9. Explicit approval to publish first release and activate channel. Existing users need the first Tauri installer once; later Tauri releases can update via the signed channel. No app account is needed for public update distribution.

## Sources checked November 2, 2026

- https://v2.tauri.app/plugin/updater/ : signatures mandatory; keys, manifest, platform artifacts, plugin APIs, HTTPS.
- https://v2.tauri.app/distribute/pipelines/github/ : GitHub Actions integration.
- https://github.com/Pskuntal1248/http-client-INTEND/blob/main/.github/workflows/package.yml : existing original Java workflow.

Native updater source cannot be compiled/linked here until native WebView prerequisites are available. A successful core test or browser Settings screenshot is not evidence of a native update installation.

Hardening: native update check requires the current project-session token. Installation holds a current-session boundary and rejects active backend requests, an assistant call or a workspace save, freezing session commands through the installation future. Unsaved editor buffers and runner-between-request intent exist only in UI; their guard is UI state, not backend proof. Native IPC UI fixture tests are not native runtime evidence.
