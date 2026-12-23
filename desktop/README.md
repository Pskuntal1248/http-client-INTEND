# INTEND desktop

The desktop application consists of:

- `src/main.tsx`: React entrypoint and workspace shell.
- `src/components/`: React UI components.
- `src/lib/`: feature utilities and the Java/Tauri transport bridge.
- `src/types.ts`: shared workspace and request models.
- `src/styles/`: application CSS and themes.
- `tests/`: frontend unit tests.
- `java-backend/`: Java 17+ runtime and JUnit tests.
- `src-tauri/`: Rust native shell, updater, and platform packaging.
- `scripts/`: build tools and browser/CLI validation fixtures.
- `docs/`: feature documentation and acceptance evidence.

## Browser preview

From this directory:

```sh
npm ci
npm run preview:local
```

Open http://127.0.0.1:1420. Enter the printed development gateway token in **Settings → General**, then click outside the field to reload. Keep the terminal open. The gateway listens only on localhost, and each preview uses isolated temporary data.

To start the website alongside the app, use `npm run dev` from the [project root](../README.md).

## Checks and native development

```sh
npm test
npm run build
npm run backend:test
npm run desktop:dev
```

The native command requires the platform Rust/WebView toolchain. Browser success is not proof of native installation or release acceptance. See [local readiness](docs/LOCAL-READINESS-238.md) for historical evidence and remaining gates.

Keep the Maven wrapper at the project root: the backend build resolves it from there. Licenses and third-party notices must remain with the source and applicable distributions.
