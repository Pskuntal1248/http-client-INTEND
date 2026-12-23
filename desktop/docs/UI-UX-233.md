# UI and interaction checkpoint233

Current source for local testing. Not a released frontend or completed product.

## Implemented

Visual workflows now live inside the main Runner workspace rather than a fixed overlay. Collection run and Visual workflows are separate views with draft state retained when switching. Canvas and selected-step details appear beside each other; the right step column scrolls independently. Definition JSON, visual form and saved library controls are available through a disclosure. Save/load/review/stop actions and view navigation stay sticky while the workspace scrolls. Fit canvas uses occupied node width; zoom and horizontal canvas scrolling remain available. Closing step details expands the canvas. Existing exact execution review, explicit start, cancellation, send limits and local library behavior remain.

Advanced Appearance null/partial/invalid JSON no longer breaks normal-control rendering. Controls fall back to valid current fields for display only. Explicit Apply still uses the existing exact-field/font/color/contrast validator. Invalid data is not silently saved.

## Fresh verification

48frontend test files /172unit tests passed. TypeScript/Vite production build passed; main bundle about801kB with size warning.

Production-preview fixtures passed: visual workspace position/adjacent step-column geometry, collection/workflow view switching with draft retention, connected graph review cancellation without execution,1100light layout, invalid Appearance null/partial refusal and full previous import/apply/export/reset/persistence checks. Existing graph scenario pass: exact review, decline, local save/load, three real localhost sends with conditions/repeats and metadata report. Canvas pass: add/edit/connect, keyboard move, saved layout, exact review cancellation, three localhost sends, trace metadata and stale report invalidation. Typed scenario pass: login/create/header and path binding, bounded GET poll, assertion failure/stop then expected-value correction, four sends per run, no POST replay and metadata-only reports. Local scenario-library save/load/delete checks passed. Runner setup/results and page-transition captures passed during this work. Unreachable workflow nodes still refuse review unless connected.

## Remaining

Dedicated History and richer Account/Team layouts remain open. Workflow selection remains a detail surface rather than an independently accepted accessibility audit. Native macOS/Windows build/install/launch, real identity/repository providers, deployed team service, production update channel and real-model usefulness remain unverified. No paid calls, push or deployment. Earlier checkpoint ledgers are prior evidence, not fresh backend results. Product screenshots use disposable localhost data.
