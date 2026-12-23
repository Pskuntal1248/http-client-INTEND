# UI and interaction checkpoint232

Source for local testing, not an installed/released native app or a completed frontend.

## Implemented

- Runner setup and results occupy the main workspace. The left explorer selects a collection, not a stack of runner settings. Repeat/pacing, data files, contracts, conditional plans and visual workflows remain available through disclosures. Entering Runner closes the per-request AI sidebar by default.
- Collection New and right-click New request open a protocol draft chooser. An existing request retains its protocol. HTTP method changes remain available. No SSL protocol was invented.
- Settings is a full-screen category page: General, Account, Extensions, Appearance, Privacy and storage, Keyboard shortcuts, Updates, Data and snapshots. Only existing functional controls are represented. General changes are explicitly saved; Appearance and keyboard controls have their own labeled actions.
- Appearance offers color/font controls, draft-then-Apply semantics and contrast validation. Import/export/reset and optional advanced JSON remain. Privacy explains saved data, session-only secrets and encrypted snapshots; crypto implementation detail is secondary. Security behavior was not changed.
- Light-theme workflow card text corrected after pixel inspection.

## Fresh validation on5November2026

48frontend unit-test files /172tests passed. TypeScript and Vite production build passed. Main bundle about801kB, with the existing size warning.

Production-preview UI tests passed: Runner setup/review cancellation/confirmed localhost execution/results/advanced controls/workflow retention/1100px and light layouts; fixed protocol choice, HTTP PATCH and SSE creation; Settings category navigation, full screen and narrow layout, shortcut edit/persist/reset, close preserves request; Appearance contrast and unknown fields refused, explicit Apply, draft-only import, palette-only export, reload persistence, theme switch, reset; optional account Google/GitHub PKCE/cancel/session/signout, exact repository source review, team review/invitation/role/isolation/CAS/removal/signout, directory mirror export/import review, folder inheritance/snapshot transfer, assertion-pack review/apply; modal focus wrap/Escape/restore; full workbench SSE detail/search/raw, HTTP, network errors/recovery, quick search, right-tool state, resize/collapse and light theme. Gallery transition test passed. Account/repository/team checks used local service fixtures, not real providers.

## Boundaries

Workflow canvas remains an overlay, not the proposed dedicated center canvas. Dedicated history/team page redesigns remain proposals. Account controls are now an actual Settings category, while richer account proposals remain proposals. Updates are existing controls, not a newly tested released update channel. Native macOS/Windows build/install/launch, real providers, deployed account/team service, production release signing and real-model usefulness remain unverified. No paid model calls, push or deployment were performed. Earlier backend test counts are not fresh results for this checkpoint.

The gallery is a separate interface tour. It does not execute the desktop app. Product screenshots use disposable local test data; the desktop app is not claimed to be a mobile app.
