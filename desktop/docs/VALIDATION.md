# Validation record

Date: November 2, 2026. Development source, not a signed release.

## Passed on Linux

- React/TypeScript production build.
- 13 frontend unit tests: portable redaction and invalid/template URL fail-closed behavior; workspace parsing/invalid imports; cURL parser, shell/file-read rejection; OpenAPI JSON operation import; Postman raw HTTP import without scripts.
- 29 Rust tests using real loopback sockets where applicable: HTTP header/body delivery and assertions; GraphQL variables; SSE events/wrong content type; real WebSocket handshake/echo/disconnect; cancellation; no write retries/redirect follow; response limits; multipart reviewed bytes; workspace restart/backups/secret exclusion/corrupt-save refusal/missing-primary recovery; oversize-save preservation; enabled environment filtering; duplicate-active-request rejection; session captures; bounded agent tool fixture/redaction/disclosure/cancel; legacy preview/non-destructive copy/unique mapping; project isolation/ID path validation/rename; session clearing.
- Real browser-to-Rust flows: HTTP body/headers/assertions, GraphQL, SSE, unreachable-server UI, save/reload, export preview, cURL import, fixture-backed agent inspect/propose/review/apply, project create/save/switch/isolation.
- Browser targeted races: save disabled after load error; delayed save keeps newer edits dirty; rapid double Send starts once; conflicting environment import rejects without mutation; non-colliding import pins incoming selected environment.
- Pixel inspection: request/response, failure, assistant patch review, local project manager and editor, on-demand assistant, at 1440x1000 and 1100x800. These are Chromium previews, not native WebViews.
- Production npm dependency audit had no vulnerabilities at the latest check. Development test dependency was updated after an advisory was detected; rerun npm audit for current advisories.

## Open acceptance gates

- Native Tauri compile/link/launch and native installers on macOS/Windows. Linux native check stops at missing GTK/GLib/WebKit development libraries. Windows cross-check stops at unavailable MinGW compiler tooling. Neither is a passed native build.
- Native command/capability behavior under actual WKWebView and WebView2, including file download/upload dialogs, keyboard behavior and window close data-loss protection.
- Real model tool-calling and output quality with a confirmed no-cost local/provider route. Local HTTP fixtures prove mechanics only.
- User acceptance of visual design and project workflows.
- More field coverage: TLS/certificate failures, long-lived internet streams, server-specific auth, adversarial payload corpus, abrupt machine/power loss during writes, accessibility and large workspaces.
- New project-management source was added after the initial independent audit; it requires its own final recheck.

## Independent audit history

The early source audit found and led to fixes for load-error overwrites, templated URL query leakage, stale agent context, double sends/orphan sessions, save size mismatch, disabled environment values, imported environment destination changes, WebSocket allocation/count mismatch, and delayed-save false success. Follow-up review caught import-selected-environment and overlapping-save guard edge cases. Passing a focused regression does not certify the complete product.

## Reproduce the browser fixture checks

Requires Python 3, Node.js, Rust and Playwright Chromium. Only local fixture endpoints are used, including a labelled compatible-model fixture, never a paid provider.

```sh
npm ci
npx playwright install chromium
cargo build --manifest-path src-tauri/Cargo.toml --features gateway --bin intend-dev-gateway
python3 scripts/validation/run.py interaction.mjs
python3 scripts/validation/run.py projects.mjs
python3 scripts/validation/run.py race-tests.mjs
```

Run on Linux/macOS with ports 1420, 4319 and 4320 free. Each run creates its own temporary fixture workspace and evidence directory. It stops its processes in `finally`, but intentionally leaves evidence/data on disk; remove the printed temporary directory yourself after review. Browser installations and native system dependencies may require separate setup. Windows native acceptance is still open.

Project session boundary: every workspace open rotates an opaque backend session token and creates fresh active-run, secret and capture maps. Stale-token commands are rejected. Old cancelled tasks hold only their old isolated engine. Interface transitions freeze edits and refuse switching while a send is starting, assistant/runner is active, or a save is pending. Poll responses carry frontend generation checks.

Enhancement batch: collection rename/delete/collapse and persistence, raw/pretty response/search/highlight/download, runner stop-on-failure and reviewed redacted report, and browser updater native-only gate exercised. Native updater config validation unit-tested; actual native check/install is not verified.

Native UI install guards additionally tested with labelled stubbed IPC: dirty state and pending save refuse install, install freezes editor with overlay. These do not run a real installer. Runtime idle-session gate is Rust-tested for stale token, active request, assistant lock, save lock and command freezing during the installation future. Unsaved editor buffers remain UI-only; no backend dirty-state claim is made.
