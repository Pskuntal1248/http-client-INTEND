# INTEND updated development checkpoint

This includes the new collection, response and runner workflows plus inactive signed-updater source. It is not a native installer or end-to-end accepted release. The earlier86fb source baseline remains separate and unchanged.

Extract to a NEW folder; do not overwrite your edits. New product: desktop/. Original unchanged Java app: root README/pom.xml. The old Java release workflow is preserved; it can publish the old product, not Tauri updates.

For user-owned Linux/macOS/Windows native builds, start with desktop/docs/PLATFORM-BUILDS.md. Run npm run native:build on each target after prerequisites. Apple Silicon Mac: npm run mac:acceptance diagnoses tools, then npm run mac:acceptance -- --build attempts the ARM64 app. No Actions enabled/run, no release published, no signing key generated.

For tested local browser+real Rust backend preview: cd desktop, npm ci, npm run preview:local. Use Settings to enter temporary gateway token printed in that terminal. For local checks: npm run check; all browser fixtures: npm run check -- --browser after Playwright Chromium/Python3 install on Linux/macOS.

Read desktop/README.md, docs/END-TO-END-STATUS.md and docs/RELEASE-AND-UPDATES.md. Native launch/installers, real-model behavior and a real signed N-to-N+1 update remain acceptance gates. Updates are disabled without a real publisher public key and approved HTTPS endpoint; no dummy key, unsigned fallback or app-account requirement. The manual artifact-only CI template is prepared under desktop/ci, not enabled.

Passed here:13 frontend tests,29 Rust tests, production build and six local browser suites. Stubbed native IPC tests are frontend guard evidence, not a real updater install. Screenshots and check evidence included. Credentials, local user data and private signing keys are not bundled.

## Copy source into your review branch

This corrected package supersedes INTEND-3.0-workflows-updater-checkpoint.zip for source handoff. App behavior is unchanged; desktop/.gitignore and this placement note were added.

Use your existing checkout of Pskuntal1248/http-client-INTEND and the approved intend-desktop-rebuild branch. Check for local changes before switching; preserve them and do not force a checkout or push. Copy only this package's desktop/ folder (including its hidden .gitignore) into the repository root, so package.json is at desktop/package.json, not desktop/desktop/package.json. Do not replace the legacy root files or .github/workflows. If desktop/ already exists in your checkout, compare it first rather than overwriting unknown changes.

Review git status and the staged diff before committing a coherent multi-file batch. Manifests and their lockfiles belong together. Do not stage node_modules, dist, target, local environment files or signing keys. desktop/ci is an inactive template; do not move it into .github/workflows as part of this source push. Use a normal non-force push to intend-desktop-rebuild, not main or tags. Your native builds and runtime tests remain separate work.
