# INTEND desktop rebuild

A local-first API workspace with your INTEND logo and solid-red/black theme. New Tauri 2 desktop shell, React/TypeScript interface and Rust protocol engine. The original JavaFX app remains at the repository root.

**Status: development build, not a verified cross-platform release.** The shared UI and Rust backend have been exercised on Linux. Native macOS/Windows installers and real-model behavior have not been verified. Do not use the preview against production systems until those acceptance checks are completed.

## Run the desktop source

Install Node.js 22+, Rust stable, and Tauri's platform prerequisites first:
https://v2.tauri.app/start/prerequisites/

- macOS: Xcode Command Line Tools, Rust, Node.js.
- Windows: Microsoft C++ Build Tools (Desktop development with C++), WebView2, Rust, Node.js.
- Linux: Tauri's documented GTK/WebKitGTK and compiler development packages.

From this `desktop` directory:

```sh
npm ci
npm run desktop:dev
```

For a native package on the target operating system:

```sh
npm run desktop:build
```

These commands are configured, but native packaging has not passed acceptance testing. Signing/notarization is not configured. No installers are included or represented as verified.

### Browser + real Rust backend preview

If you cannot build the native WebView yet, Node.js and Rust are enough to exercise the shared app:

```sh
npm ci
npm run preview:local
```

Open `http://127.0.0.1:1420`, open Settings, and enter the development gateway token printed by the script. This token is temporary and is held in browser session storage. The preview uses a new isolated temporary data directory every launch. It does not read your real INTEND files. Keep that terminal open; stop with Ctrl+C. The temporary data directory remains on disk for inspection; delete it when finished. The token is printed locally, not a persistent account credential. First Rust compilation can take several minutes.

This is a real Rust protocol backend behind a loopback-only authenticated gateway, not a mocked UI. It is still **not** the native Tauri window. Do not expose port 4319 or the development token to other machines.

## What is implemented

- Local projects: create, describe, switch and rename projects. Separate saved requests/environments, local only.
- Persistent collection sidebar, request tabs, editable query parameters, headers, raw bodies, auth, tests, capture rules and notes.
- HTTP methods GET, POST, PUT, PATCH, DELETE, HEAD and OPTIONS.
- GraphQL query/mutation over HTTP POST with JSON variables. No schema explorer or subscriptions.
- Text WebSocket send/receive, binary-frame byte counts, stop/disconnect. Binary editing is not provided.
- Server-Sent Events viewer. No automatic reconnection or Last-Event-ID replay.
- Response body, real response headers, status, elapsed time, size, assertions and session timeline.
- Declarative status/body/JSON Pointer/time assertions and sequential HTTP/GraphQL collection runner. No arbitrary scripts.
- Session-only response capture variables for chaining with `{{NAME}}`, plus `{{uuid}}` and Unix-second `{{timestamp}}`.
- Multipart upload of a user-selected file, up to 10 MB, with optional `data` text field. Attachments stay session-only and are not saved/exported.
- INTEND portable workspace import/export with explicit review. No live collaboration service and no built-in Git push/pull. Save the JSON in your own repository if desired.
- cURL parser (common URL/method/header/raw-data flags), OpenAPI 3.x JSON operations, Postman v2 raw HTTP request import. Scripts, external file reads, YAML, remote references and unsupported body/auth inheritance are not executed or silently approximated.
- Legacy JavaFX request/history preview into copies, with explicit environment mapping and warnings. Originals are not changed.
- Integrated AI investigation loop using an OpenAI-compatible tool-calling model: selected request inspection, deterministic lint, optionally included redacted JSON response and review-only request patch proposal. At most 4 model calls, 1,200 output tokens per call; cancellation supported. The assistant cannot send requests, execute code, read files, change credentials or apply its own patch.

Not implemented: gRPC, MQTT, Socket.IO, MCP, OAuth flows, cookie jar, client certificates, arbitrary scripts, hosted workspaces, real-time co-editing, sync service, schedules/monitors, streaming AI output, secure persistent OS keychain, native release signing and auto-updates for the new app.

## AI setup and limits

No model, API key or paid service is bundled. The default URL `http://localhost:11434/v1` is a configurable local OpenAI-compatible endpoint, not proof that a model is installed or running. Supply a model ID that supports tool calls. A model that lacks tool calling is not an accepted substitute for the agent workflow.

A remote provider requires HTTPS and explicit disclosure approval. Provider usage can cost money. Check its current free quota or pricing before enabling it. This handoff made **no real-model calls**. Tests use labelled local protocol fixtures and do not count as real model quality evidence.

Only approved selected context is available to model tools. Auth values and named secrets are omitted, URL queries are stripped or fail closed, bodies/responses are excluded by default, and non-JSON bodies are omitted. Redaction cannot infer every private field: paths, ordinary fields and your typed prompt can still contain private data. Review before sending. AI responses are suggestions, not verified API facts.

## Data, privacy and migration

Native data root: `~/.intend` on macOS/Linux, `%USERPROFILE%\.intend` on Windows.

- Original workspace: `workspace-v3.json`, with `workspace-v3.previous.json` backup after a valid previous save.
- New projects: `projects/<validated-UUID>/project.json` and their own workspace/backup files.
- Saved bodies, ordinary headers/params and notes may contain private data and are local files. Only dedicated/marked secret fields are excluded from saves.
- Auth, marked secret variables/headers/params, uploads, capture values, response history and provider keys are session-only. Re-enter after restart. Switching projects clears session secrets/captures/history.
- Exports omit bodies, notes, GraphQL variables, URL query/userinfo and named secret values by default. Paths and ordinary values may still be private. Inspect every exported JSON file. No sharing is automatic.
- Load corruption blocks saving. Missing primary with an existing backup also blocks saving. Restore the backup after inspecting it; do not overwrite the only recoverable copy. Saving over a corrupt primary is refused.
- Legacy `saved-requests.json`, `history.json`, `intend-config.json` and idempotency files are left untouched. Existing plaintext legacy credentials remain where the old app put them; this rebuild does not silently delete or claim to encrypt them.
- Legacy saved DEV/PROD selections are pinned to copied unique environments. Only BASE_URL and ENV are copied. Basic username and credentials require re-entry in Auth. History lacks auth/env metadata and is provisionally pinned to copied DEV, requiring destination review before sending. Captured old variables/idempotency history are not imported.
- Request headers in the old app were generated, not saved. New requests use explicit headers and do not impersonate Chrome or claim to bypass WAFs.
- No automatic retries or redirects. An Idempotency-Key does not guarantee duplicate protection unless the server honors it. Mutating sends and runner execution require confirmation in the interface.

## Checks

```sh
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

See `docs/VALIDATION.md` for the exact verified scope and remaining acceptance gates. No claim of zero bugs, complete Postman parity or "all protocols" is made.

One command for the core development checks after installing dependencies:

```sh
npm run check
```

For all shipped browser fixture regressions too, first install Chromium with `npx playwright install chromium`, then on Linux/macOS run `npm run check -- --browser`. No real provider is contacted by these checks.

## Next local workflow batch

Whole-collection rename/delete/collapse, active-request-safe moves, response pretty/raw/search/highlight/text-preview download, and runner stop-on-failure plus reviewed report export are now implemented. Reports exclude URLs, bodies, headers and captured values; request names may still be private. Response download is explicitly confirmed and may contain secrets. It saves only received UTF-8 preview text, not a complete binary transfer.

Manual native signed-updater source is added, **not activated**. Settings tells browser users it is native-only. Without a real embedded publisher public key and HTTPS endpoint no check/install is attempted. See `docs/RELEASE-AND-UPDATES.md` and `docs/END-TO-END-STATUS.md`. Signing keys, verified native builds, actual update channel and real-model acceptance remain unfinished. No in-place updater from old Java to Tauri is claimed.

User-owned platform builds: `npm run native:build` on each target OS. Read `docs/PLATFORM-BUILDS.md` first for Linux development packages, macOS Command Line Tools/ARM64 target and Windows MSVC/WebView2 prerequisites. These scripts do not authorize or perform a release publication.
