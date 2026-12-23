> Historical November3 baseline document,not a current restoration inventory. See RESTORATION-STATUS.md for current source deltas and MCP-ASSISTED-INVESTIGATION.md for the exercised end-to-end MCP workflow. Entries below saying unsupported/not implemented can be stale after restoration. No native or live-provider acceptance is implied.

# End-to-end delivery status

The desired finish line is install > use actual protocols and AI > save/share deliberately > receive a signed app update. A source archive is a checkpoint, not that finish line.

| Workflow | Current evidence | Remaining gate / next step |
| --- | --- | --- |
| HTTP/GraphQL, WebSocket/SSE, stop/failure paths | Actual Java loopback fixtures, Rust child-process bridge checks and browser interaction tests | Target-native WebView and real service smoke checks |
| Local projects and save/reopen | Separate storage, opaque runtime sessions, late-task isolation, corruption/backup guards; focused audit | Abrupt power-loss recovery, target-native file/dialog behavior |
| Collections, response inspection, runner | Whole-group rename/delete/collapse, request moves; raw/pretty/search/text download; stop-on-failure and reviewed report | Development regression passes; target-native interaction acceptance remains open |
| Portable sharing | Reviewed/redacted file export and import. No automatic recipient disclosure | User reviews file and chooses their Git or file-sharing route. Live sync intentionally not implemented |
| Integrated AI | Bounded inspect/lint/propose tools, consent, cancellation and reviewed apply. Local fixture mechanics verified | Real tool-capable model on an approved no-cost route, real request quality acceptance. No provider/key bundled |
| Installable desktop | Tauri source and native build commands; artifact-only manual CI template | First target OS/CPU, native build/launch. Current environment lacks GTK development packages; Windows cross toolchain unavailable. No verified installer yet |
| Signed update | Native updater source, embedded key/HTTPS endpoint validation, manual check/review/install, no unsigned fallback; disabled without publisher configuration | Secure owner-controlled signing key, approved repository changes/secrets and draft release assets, native N-to-N+1 test, explicit publication approval |
| Existing GitHub Actions | Current upstream Java17/jpackage + real public release job inspected | It is the old product. Keep unchanged; new Tauri path must not accidentally trigger it |
| Native request OAuth | Not implemented | RFC8252 browser + PKCE, redirect/issuer/client configuration, cancellation, token handling and provider-specific acceptance needed. This authenticates API requests, not app users |
| Persistent OS keychain | Dependency present but no user data stored there | Per-platform persistent secret policy, actual Keychain/Credential Manager/Secret Service availability; no plaintext fallback. Session-only secrets remain default |
| Extra protocols | Not implemented | gRPC needs proto/reflection and unary/streaming/TLS design; MQTT needs broker/QoS/session/reconnect design. No fake tabs or claims of coverage |

## First decisions that unlock actual acceptance

1. Which computer will be the first acceptance target: macOS (Apple Silicon/Intel), Windows (x64/ARM), or Linux? Native installers and signed upgrades must be tested on the selected target, not inferred from browser previews.
2. Which real tool-capable model can be used without spending: an installed local model, or an owner-approved provider with verified no-cost quota? Keys, if needed, must be supplied through secure secret entry, not chat.
3. When native smoke checks pass, approve a specific repository change and signing-key/repository-secret setup for draft release testing. Actual public release publication remains a separate explicit step. No app account is necessary for update delivery.

No cloud service, OAuth client account, signing identity, provider account, paid call, push or release was created here.

## Research qualification

- Native OAuth: https://www.rfc-editor.org/rfc/rfc8252 requires an external user-agent and PKCE for public native clients. An embedded password/login form would be the wrong substitute.
- Keyring crate platform models: https://docs.rs/keyring/latest/keyring/ . OS backend availability and sandbox access must be tested, not inferred from crate inclusion.
- gRPC Rust implementation surface: https://docs.rs/tonic/latest/tonic/ . Adding a dependency is not a schema-aware API-client workflow.
- MQTT Rust implementation surface: https://docs.rs/rumqttc/latest/rumqttc/ . Reconnection/session semantics and broker side effects need explicit client behavior and fixture acceptance.

These are scoped follow-on workflows. They are not represented as implemented by this batch.
