# INTEND

A local API workspace with a React desktop frontend, Java runtime, Tauri native shell, and separate Next.js website.

## Desktop beta

[Download INTEND 3.0.0-beta.1](https://github.com/Pskuntal1248/http-client-INTEND/releases/tag/desktop-3.0.0-beta.1) for macOS on Apple silicon, Windows x64 or Debian/Ubuntu amd64. Back up existing projects before testing. These test builds lack publisher signing and Apple notarization. Keep system security protections enabled.

The installer includes Java. Python-based analysis requires Python 3 on PATH, and repository tools require Git. Model providers may require an API key. Account sign-in requires a configured service.

Select **Send a sample request**, review the endpoint, then select **Send**. Inspect the response and select **Save changes**. Right-click requests in Collections for rename and deletion.

## Requirements

- Node.js 20.9+ and npm
- Java 17+ JDK (`JAVA_HOME` if Java is not on `PATH`)
- Rust and platform-native tools only for the native Tauri app

## Start the whole project

From this directory:

```sh
npm ci
npm run setup
npm run dev
```

- Desktop browser preview: http://localhost:1420
- Website: http://localhost:3000
- Java development gateway: loopback port `4319`

The desktop startup builds and tests the Java runtime, then prints a random gateway token. Open **Settings → General**, paste the token into **Development gateway token**, and click outside the field. The page reloads and opens the workspace. Each preview uses isolated local data; it is not the native desktop app or an existing workspace. Never expose the development gateway publicly.

After the workspace loads, [desktop onboarding](desktop/docs/ONBOARDING.md) offers local setup, optional configured-service sign-in, and a separate sample project. Replay it with **Getting started**; no requests or model calls run automatically.

Keep the terminal open; press Ctrl+C to stop both services. Starting a second preview is refused when these ports are occupied.

## Layout

```text
.
├── desktop/
│   ├── src/
│   │   ├── main.tsx          Application entrypoint and workspace shell
│   │   ├── types.ts          Shared workspace/request models
│   │   ├── components/       React UI components
│   │   ├── lib/              Transport bridge and feature utilities
│   │   └── styles/           Application styles and themes
│   ├── tests/                Frontend unit tests
│   ├── java-backend/         Java runtime and JUnit tests
│   ├── src-tauri/            Rust native shell and packaging
│   ├── scripts/              Build and validation tools
│   ├── docs/                 Feature documentation and acceptance records
│   └── public/               Desktop static assets
├── website/
│   ├── src/                  Next.js pages, components, and styles
│   ├── content/              Published documentation
│   ├── public/               Website images, media, and fonts
│   └── scripts/              Website checks
├── scripts/                  Shared development and cleanup commands
├── .mvn/, mvnw, mvnw.cmd      Maven wrapper required by the Java build
└── .local/                   Ignored local backups, logs, process IDs, and temp files
```

The apps keep separate dependency lockfiles. Install their dependencies with `npm run setup`; root dependencies provide formatting tools, not a shared application workspace.

## Common commands

| Command                      | Purpose                                          |
| ---------------------------- | ------------------------------------------------ |
| `npm run setup`              | Install desktop and website dependencies         |
| `npm run dev`                | Start desktop preview, Java gateway, and website |
| `npm run dev:desktop`        | Start only the desktop browser preview           |
| `npm run dev:website`        | Start only the website                           |
| `npm test`                   | Run frontend unit tests                          |
| `npm run test:backend`       | Run Java tests                                   |
| `npm run build`              | Build both frontends                             |
| `npm run format`             | Format active TS/JS/CSS/JSON/Java/XML source     |
| `npm run format:check`       | Check formatting without changing files          |
| `npm run clean -- --dry-run` | List removable build output                      |
| `npm run clean`              | Remove build output after previews stop          |

Native development remains `npm --prefix desktop run desktop:dev`. See [desktop documentation](desktop/README.md) and [website documentation](website/README.md) for app-specific details.

Rust formatting: `cargo fmt --manifest-path desktop/src-tauri/Cargo.toml`.
Python formatting, with Black installed in your tooling environment: `python3 -m black desktop/scripts`.

## Local files and cleanup

Dependencies and generated files are ignored rather than treated as source. The cleanup command never deletes source, tests, licenses, lockfiles, installed dependencies, workspace data, or backups. It refuses to remove build output while a local preview or gateway is running.

Old recovery snapshots, comparison-only Rust code, obsolete design-preview scripts, and stale source inventories were removed from the active tree after byte-for-byte archive verification. They are recoverable from `.local/backups/archived-project-history.tar.gz`; `.local/backups/cleanup-manifest.json` records the original paths. Earlier formatting/layout backups are retained there too. These local archives are not application inputs and are not included in source control.

Existing background-session logs and process IDs are in `.local/logs/` and `.local/run/`. An already-running older preview may still use `.local-tmp/`; its data is deliberately preserved. New combined previews use `.local/tmp/`. Normal `npm run dev` output goes to the terminal.

## Verification boundaries

Browser previews and local fixture tests do not prove native macOS/Windows installation, signing, keychain behavior, live account/team services, or real AI-provider behavior. No AI provider or credentials are bundled. See [local readiness](desktop/docs/LOCAL-READINESS-238.md) for the historical acceptance boundaries.
