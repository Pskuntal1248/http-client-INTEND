# Native acceptance handoff

Prepared against source229 plus this handoff. No Mac/Windows native build,installer,launch or update has been accepted. Linux browser and Java fixture passes do not establish native readiness. This handoff is for the existing Apple Silicon Mac with8GB RAM and Windows11PC without WSL. Do not create a second checkout,change branches,reset Git or overwrite unrelated changes. Work in the existing repository's desktop subdirectory. Parent Maven wrapper files must remain one level above it.

## What the code actually packages

- React production output:desktop/dist. Rust/Tauri entry:desktop/src-tauri/src/main.rs.
- Java shaded JAR:desktop/java-backend/target/intend-runtime.jar. Target-native jlink runtime:desktop/java-backend/target/runtime. A Linux runtime is not portable to Mac/Windows.
- tauri.conf.json maps those to packaged java/intend-runtime.jar and java/runtime/. Release mode uses that bundled java or java.exe,not JAVA_HOME. Debug mode uses JAVA_HOME or PATH Java.
- Local user data is HOME/.intend or USERPROFILE\.intend,not in the checkout. Back it up privately with the app stopped before first launch. Do not delete it as a repair step. No automatic migration from old Java installers is promised.
- Python3 is NOT bundled. Current Java code launches literal python3 for source analysis and Python chat. Verify python3 -I -c locally;Windows python or py alone is insufficient. Finder-launched Mac app may have a different PATH from Terminal. GUI Python availability must be tested,not inferred from preflight.
- No release signing key or active updater endpoint is configured. Dev version3.0.0-dev is not a published product version. Local macOS ad-hoc build is not Developer-ID notarization;Windows installer trust/SmartScreen remains unverified.

## Common preparation

Install native Node22+,full native JDK17+ including jlink,Rust stable/cargo/rustup,Python3.9+ callable as python3,and Git. Keep JAVA_HOME pointed at that target JDK. Tools,Node,JDK and Rust must agree on CPU architecture. Fetching npm/Maven/crate/Tauri packaging dependencies needs internet and disk;there is no paid model call. Close unrelated heavy apps on the8GB Mac. The helper uses one Cargo worker,one frontend test worker and default Maven heap1GiB. It does not guarantee a build will fit8GB or predict duration.

Preserve the existing repository and unrelated changes. Read git status yourself if useful;the helper never changes Git state. Make a private backup of existing .intend data and edits. Do not paste credentials,keys or private data into failure reports.

## Commands

Run from desktop after OS-specific prerequisites below. These commands do not automatically install system tools,launch the app,publish,sign,deploy or execute on another machine.

```sh
npm run native:acceptance
npm run native:acceptance -- --build
```

Preflight diagnoses the target and exits without dependency installation or build. Build mode repeats preflight,then npm ci,frontend unit tests/production build,Java package tests+jlink,cargo no-desktop bridge tests,and Tauri native packaging. npm ci replaces node_modules,not source or user data;build outputs under dist/target can be replaced. Do not run a second build concurrently. The script resolves npm-cli through Node,avoiding direct Windows .cmd spawning;it stops at first error. Signing/updater environment/configuration is refused rather than used silently. No signing secrets are printed. Existing environment flags are not cleared or altered globally.

Evidence goes under desktop/java-backend/target/native-acceptance-<timestamp>/build.log and summary.json. These logs contain local paths/tool output and may be private. The build helper verifies actual artifact presence and records modified timestamp/byte size/SHA256 (incremental artifacts may retain older timestamps;no freshness is inferred from timestamp alone);on Mac it also checks bundled Java resources. That is not install/runtime proof. The build summary explicitly says runtimeAcceptance:not-run even when packaging succeeds. Keep actual terminal errors if preflight stops before evidence creation.

### Apple Silicon8GB Mac

Use native ARM64 Terminal/Node/JDK/Rust,not Rosetta. Install Xcode Command Line Tools:check xcode-select -p and xcrun --find clang;when absent,install through Apple's xcode-select --install and finish before rerunning. Full Xcode is not required for desktop-only Tauri.

Set JAVA_HOME in the current Terminal to the installed ARM64 JDK,for example only after verifying /usr/libexec/java_home -V lists the intended version:

```sh
/usr/libexec/java_home -V
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
node -p 'process.platform+" "+process.arch'
rustc -vV
```

If the intended JDK is newer,use its actual version in the selector. Preflight verifies major17+ and architecture. Expected Rust host/target:aarch64-apple-darwin. If not installed,run rustup target add aarch64-apple-darwin explicitly. The helper does not auto-add it. Node process.arch must be arm64.

Expected artifact path after successful packaging:

`desktop/src-tauri/target/aarch64-apple-darwin/release/bundle/macos/INTEND.app`

Confirm that actual bundle exists and contains its Java resources. Open this built app in Finder for real GUI/runtime acceptance. Keep exact Gatekeeper error if blocked. Do not disable Gatekeeper,strip quarantine or substitute a browser preview. A Terminal-launched successful Python feature does not prove Finder PATH works.

### Windows11,noWSL

Use native PowerShell or a Visual Studio Developer PowerShell,not WSL/Linux/MinGW. Install Microsoft Visual Studio2022 C++ Build Tools with Desktop development with C++,MSVC and a Windows10/11SDK;install Microsoft Edge WebView2 Evergreen Runtime. Tauri Windows requires C++ tools and WebView2. NSIS-only bundling is selected to avoid relying on MSI/WiX's optional VBScripting path;packaging may download NSIS tooling. These choices are not proof it builds.

Install native x64 Node/JDK/Rust for an x64 PC. For an ARM64 PC,use matching native ARM64 tools and required ARM64 C++ components;that path is unverified. Preflight checks native Windows build>=22000 and exact Rust host. Expected target:x86_64-pc-windows-msvc for x64 or aarch64-pc-windows-msvc for ARM64. If absent,install only the matching target with rustup target add <actual-target>. No WSL is needed.

Set JAVA_HOME to your actual native JDK installation for this session,not a guessed path:

```powershell
$env:JAVA_HOME = (Read-Host 'Full installed JDK folder,without bin')
& "$env:JAVA_HOME\bin\java.exe" -version
node -p "process.platform+' '+process.arch"
python3 -I -c "import sys;print(sys.version)"
rustc -vV
npm run native:acceptance
npm run native:acceptance -- --build
```

If PowerShell blocks npm.ps1,invoke npm.cmd for these commands rather than weakening global execution policy. The helper uses Node for subsequent npm actions. If python3 launches Store alias or is missing,fix the installed Python executable/PATH manually before continuing;python.exe or py.exe alone does not satisfy current application code.

Expected artifact directory:

`desktop\src-tauri\target\x86_64-pc-windows-msvc\release\bundle\nsis\`

Use aarch64-pc-windows-msvc only for a verified ARM64 build. Inspect the real installer filename in that directory;this handoff does not invent one. Install that actual local artifact with normal owner consent,record installation and launch behavior. Keep SmartScreen/signing prompts;do not disable Windows security or assume an unsigned local build is trusted distribution.

## Actual acceptance evidence,after successful build

Record OS/build,CPU/RAM,source checkpoint,artifact path and timestamp. Confirm Settings says Native desktop,not browser preview. A successful packaging log is only build acceptance.

1. Launch actual bundle/installed app. Capture full window,logo,menus and Settings runtime label. Check layout at target display scale,drag/minimize/maximize and close controls.
2. In a disposable local project,create/edit/save request,quit/reopen and verify exact data. Test unsaved close protection. Preserve existing projects. Record .intend data path privately,not contents.
3. Against an owner-controlled disposable service,explicit GET/POST/GraphQL body/header/status,assertion pass/fail,error and cancellation. No production mutations. Never use sample screenshots as proof the native app sent a request.
4. Native file attach and reviewed export/import/download dialogs. Verify output bytes and re-open. This is an important WKWebView/WebView2 gate,not covered by browser download success.
5. Open a small read-only Java/Python folder,review selection,analyze locally,run Python project investigation,prepare route/test draft and add only after review. No model account is needed. Test both normal Finder/Start-menu launch and any Terminal route;record missing Python PATH errors distinctly.
6. Typed workflow bindings/body polling/assertion stop;collection failure/report;project switch while idle and cancel an active controlled session. Verify no old response crosses projects. Native SSE/WS/gRPC/other protocol checks need controlled endpoints;untested protocols stay unverified.
7. Real model usefulness is separate. Do not set up or call a paid/external provider merely to finish this list. Only an already approved model/provider with exact payload/cost review can be tested;otherwise record not run.
8. Manual updater should say not activated with current empty key/endpoint. Do not activate signing/release to make it pass. Installed N-to-N+1/tamper/rollback remains a separate approved release workflow.

## Failure collection

Stop at first failing stage. Keep summary.json,build.log,exact command,OS/architecture,artifact existence and error screenshot. State whether failure is prerequisite,compile/package,install,launch,Java child,Python PATH,data persistence,file dialog,protocol or update. Redact usernames/private paths/URLs/tokens/source before sharing. Do not upload .intend,environment dumps,credentials,private repositories or full user response bodies. Do not retry by deleting data,changing branches,turning off security or creating signing keys. Return the concise error and relevant reviewed log excerpt for repair.

Official references checked while preparing this handoff:
https://v2.tauri.app/start/prerequisites/
https://v2.tauri.app/distribute/windows-installer/
https://v2.tauri.app/distribute/macos-application-bundle/
