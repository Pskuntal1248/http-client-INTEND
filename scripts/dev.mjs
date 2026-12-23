import { spawn, spawnSync } from 'node:child_process';
import { mkdir, realpath } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Start the project with npm run dev.');

async function portInUse(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    const finish = (used) => {
      socket.destroy();
      resolve(used);
    };
    socket.setTimeout(1000);
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(true));
  });
}

const ports = [1420, 3000, 4319];
const occupied = (await Promise.all(ports.map(portInUse)))
  .map((used, index) => (used ? ports[index] : null))
  .filter(Boolean);
if (occupied.length) {
  console.error(`Ports already in use: ${occupied.join(', ')}. Stop existing previews first.`);
  process.exit(1);
}

const temporaryPath = join(root, '.local', 'tmp');
await mkdir(temporaryPath, { recursive: true });
const env = { ...process.env, TMPDIR: await realpath(temporaryPath) };
const services = [
  ['--prefix', 'desktop', 'run', 'preview:local'],
  ['--prefix', 'website', 'run', 'dev', '--', '--hostname', '127.0.0.1', '--port', '3000'],
];
const children = [];
let closing = false;

function close(code = 0) {
  if (closing) return;
  closing = true;
  process.exitCode = code;
  for (const child of children) {
    if (!child.pid) continue;
    try {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        process.kill(-child.pid, 'SIGTERM');
      }
    } catch (error) {
      if (error.code !== 'ESRCH') console.error(error.message);
    }
  }
}

for (const args of services) {
  const child = spawn(process.execPath, [npmCli, ...args], {
    cwd: root,
    env,
    stdio: 'inherit',
    detached: process.platform !== 'win32',
  });
  children.push(child);
  child.once('error', (error) => {
    console.error(error.message);
    close(1);
  });
  child.once('exit', (code, signal) => {
    if (!closing) close(code ?? (signal ? 1 : 0));
  });
}

process.once('SIGINT', () => close());
process.once('SIGTERM', () => close());
console.log('Desktop: http://localhost:1420 · Website: http://localhost:3000');
console.log('Enter the desktop gateway token printed below in Settings > General.');
