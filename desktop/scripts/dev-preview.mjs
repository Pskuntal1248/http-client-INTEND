// Local development preview for environments without native WebView dependencies.
// This is not the native Tauri app. A random session token protects the loopback gateway.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const token = randomBytes(24).toString('hex');
const data = await mkdtemp(join(await realpath(tmpdir()), 'intend-preview-'));
const env = { ...process.env, INTEND_DEV_TOKEN: token, INTEND_DATA: data };
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
  : 'java';
console.log('INTEND development preview. This is not a native desktop verification.');
console.log('Isolated preview data:', data);
console.log('Open http://localhost:1420, then Settings and enter this development gateway token:');
console.log(token);
console.log(
  'The token protects this temporary local preview, not an account. It is not saved to the project.',
);
const children = [
  spawn(java, ['-jar', 'java-backend/target/intend-runtime.jar', 'gateway'], {
    cwd: root,
    env,
    stdio: 'inherit',
    shell: false,
  }),
  spawn(
    process.env.npm_execpath ? process.execPath : npm,
    process.env.npm_execpath ? [process.env.npm_execpath, 'run', 'dev'] : ['run', 'dev'],
    { cwd: root, env, stdio: 'inherit', shell: false },
  ),
];
let closing = false;
function close() {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill('SIGTERM');
}
for (const child of children) {
  child.on('error', (error) => {
    console.error(error.message);
    close();
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    if (!closing) {
      close();
      process.exitCode = code || 0;
    }
  });
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
