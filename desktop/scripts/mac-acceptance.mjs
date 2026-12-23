// First native acceptance target: Apple Silicon. Does not install prerequisites, publish or create keys.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const cwd = join(dirname(fileURLToPath(import.meta.url)), '..');
if (process.platform !== 'darwin') {
  console.error(
    'Run this on the Apple Silicon Mac. A Linux/browser run cannot verify the Mac app.',
  );
  process.exit(1);
}
if (process.arch !== 'arm64') {
  console.error(
    'This terminal is not running ARM64 Node. Use a native Apple Silicon terminal/Node, not Rosetta, then retry.',
  );
  process.exit(1);
}
const preflight = [
  ['sw_vers', []],
  ['xcode-select', ['-p']],
  ['xcrun', ['--find', 'clang']],
  ['node', ['--version']],
  ['npm', ['--version']],
  ['java', ['-version']],
  ['cargo', ['--version']],
  ['rustc', ['-vV']],
];
for (const [command, args] of preflight) {
  console.log('\nPrerequisite:', command, ...args);
  const r = spawnSync(command, args, { cwd, stdio: 'inherit', shell: false });
  if (r.error || r.status !== 0) {
    console.error('Missing prerequisite. See docs/MAC-ACCEPTANCE.md. Nothing was installed.');
    process.exit(1);
  }
}
if (!process.argv.includes('--build')) {
  console.log(
    '\nPrerequisites found. Run npm run mac:acceptance -- --build to install locked npm dependencies, test and build the native app. No publication or signing key creation.',
  );
  process.exit(0);
}
const steps = [
  ['npm', ['ci']],
  ['npm', ['run', 'check']],
  ['rustup', ['target', 'add', 'aarch64-apple-darwin']],
  ['npm', ['run', 'backend:bundle']],
  [
    'npm',
    [
      'run',
      'tauri',
      '--',
      'build',
      '--features',
      'desktop',
      '--target',
      'aarch64-apple-darwin',
      '--bundles',
      'app',
    ],
  ],
];
for (const [command, args] of steps) {
  console.log('\nNative acceptance build:', command, ...args);
  const r = spawnSync(command, args, { cwd, stdio: 'inherit', shell: false });
  if (r.error || r.status !== 0) {
    console.error(
      'Native build did not pass. Preserve the error log; no acceptance claim is made.',
    );
    process.exit(r.status || 1);
  }
}
console.log(
  '\nNative build succeeded. This is not runtime acceptance. Open src-tauri/target/aarch64-apple-darwin/release/bundle/macos/INTEND.app and follow docs/MAC-ACCEPTANCE.md. No Gatekeeper bypass is performed.',
);
