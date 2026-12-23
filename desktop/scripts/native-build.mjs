// User-owned target-platform build. No release publication or signing-key creation.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const cwd = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
if (!['darwin', 'linux', 'win32'].includes(process.platform))
  throw Error('Unsupported desktop platform');
const target =
  process.platform === 'darwin' && process.arch === 'arm64' ? 'aarch64-apple-darwin' : null;
const args = ['run', 'desktop:build'];
if (target) args.push('--', '--target', target);
for (const [cmd, a] of [
  [npm, ['ci']],
  [npm, ['run', 'check']],
  [npm, args],
]) {
  const actual =
    cmd === npm && process.env.npm_execpath
      ? [process.execPath, [process.env.npm_execpath, ...a]]
      : [cmd, a];
  const r = spawnSync(actual[0], actual[1], { cwd, stdio: 'inherit', shell: false });
  if (r.error) {
    console.error(r.error.message);
    process.exit(1);
  }
  if (r.status) process.exit(r.status);
}
console.log(
  'Native build passed on this machine. Launch and acceptance are separate: see docs/PLATFORM-BUILDS.md. No release was published.',
);
