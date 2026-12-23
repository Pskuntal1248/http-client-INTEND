# Current local cross-workflow acceptance

On Linux with Node22+, Python3, Java17 JDK/JAVA_HOME, installed locked npm dependencies, and the fixture browser tooling, run:

```sh
npm run acceptance:local
```

The current browser scripts require `/usr/bin/google-chrome-stable` and Playwright tooling. The command refuses other operating systems rather than presenting Linux fixtures as native acceptance. It does not install dependencies, configure user accounts or access user data. Run from the restored `desktop` directory. It builds/tests the frontend, runs Java tests and builds the target-platform bundled Java runtime, then performs22 sequential workflow checks. Each browser check uses production frontend preview and that bundled runtime with a fresh temporary data directory. Ports1420,4319,4320 must be free. No automatic retries. Failure/timeout stops and records an incomplete summary with the failed stage. Stage timeouts terminate the process group; inner browser runner handles SIGTERM and owns its fixture child cleanup.

`python3 scripts/validation/current-acceptance.py --prepared` skips unit/build/bundle preparation explicitly. It checks required outputs/modules and prints JAR SHA256, but file existence is not proof freshness. The caller owns fresh preparation. Summary labels preparation caller-owned, never silently claims it ran. Default mode runs preparation itself. Summary becomes complete only after every selected stage passes. JSON summaries live in a newly printed temporary directory, not a user project or cloud. Logs/screenshots contain controlled fixture data only; do not substitute user/private data.

Coverage:
- Headless exact collection approval/cancel,fail-fast/continue and JSON/JUnit.
- Saved dependency-scenario captures,branches,recovery failures and stale inputs.
- Frozen saved OpenAPI contract failures/incomplete/all-pass and stale associations.
- HAR import/review/save/reload/explicit test send; export candidate review/clearing/approval invalidation.
- Desktop contract runner stop/continue/repeats; assertion packs; saved folder rename/export/import/delete with unrelated records retained.
- Typed visual workflow authoring,bindings/body polling/assertion stops,persisted positions and revision-checked library.
- Local account sign-in,separate read-only repository selection and private team-role/snapshot/audit flows.
- Java17/Python source selection/route/test drafts and explicit local test;shared Python project investigation and exact model-turn review.
- Semantic Git conflict canonical/two-parent finish and merge abort lifecycle in disposable repos.
- Private exact request reproduction and explicitly approved loopback companion execution.
- Mock-model selected MCP exact remote-action/result-disclosure reviews.

The suite does not launch MQTT, because none of these chosen workflows needs it. Protocol-specific MQTT tests remain separate and unclaimed here. No test or failure is silently skipped/retried. The historical `check --browser` list remains separate, not a current complete acceptance checklist.

Checkpoint222 evidence: fresh163frontend/483Java tests and production build passed; target Java runtime rebuilt; prepared-mode16workflow run passed. The archived summary records those16workflow stages only, with preparation explicitly caller-owned. Earlier runs surfaced stale selectors/status duplication and an incorrect whole-workspace-empty expectation after subtree deletion. Fixed the fixture to verify deleted D subtree absent and three unrelated requests retained. Application behavior was not changed to make the fixture green. Intermittent unnecessary MQTT bind failures were removed by explicit suite-scoped fixture omission, not retried away. An outer execution cutoff interrupted one full-suite attempt; its summary stayed incomplete and a clean complete rerun passed.

Not acceptance of installed native macOS/Windows/Linux app behavior,real model/provider usefulness,signed upgrade/rollback,OS keychain across platforms,deployed cloud/accounts/authenticated Git/native visual parity,production/distributed load or complete schemas/protocols. Those gates remain in CURRENT-SCOPE-ACCEPTANCE.md. More passing tests do not close them.

Checkpoint228 preparation:515Java/168frontend/build passed;bundled Java runtime rebuilt. The expanded22-stage command is the current executable checklist,not a new claim that its full aggregate passed. Seven-area representative suite is recorded separately in SEVEN-AREA-CLOSURE.md.
