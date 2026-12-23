# Desktop validation tools

These scripts are test tooling, not application runtime modules. Keep them separate from `src/`.

- **Unit/build checks:** `npm run check` in `desktop/` runs frontend tests/build, the Java build, and Rust bridge tests.
- **Browser regressions:** `npm run check -- --browser` selects scripts through `scripts/validate.mjs` and the disposable fixture runner `run.py`.
- **Cross-workflow acceptance:** `npm run acceptance:local` runs `current-acceptance.py`; native acceptance has separate commands in `desktop/package.json`.
- **Fixture services:** Python and Node fixture servers support deterministic local tests. They are not production services.
- **Request-creation connection regression:** with Vite running on port 1420, run `node scripts/validation/new-request-connection.mjs`. It mocks the gateway and does not save or send real requests. Playwright Chromium must be installed.

Not every targeted regression runs in the default suite. A script name beginning with `restored-`, or the absence of a static caller, does not make it obsolete: the fixture runner accepts individual filenames dynamically.

The old standalone visual prototypes that referenced unavailable `/downloads/` projects, plus checkpoint-archive management scripts, were moved out of the active tree into the verified local history archive described in the root README. Actual regressions, fixtures, and acceptance checks are retained.
