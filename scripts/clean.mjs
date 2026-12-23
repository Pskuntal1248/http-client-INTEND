import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dryRun = process.argv.includes('--dry-run');
const unknown = process.argv.slice(2).filter((arg) => arg !== '--dry-run');
if (unknown.length) throw new Error(`Unknown cleanup arguments: ${unknown.join(', ')}`);

// Only reproducible build output is eligible. Never include workspace data or backups.
const outputs = [
  'desktop/dist',
  'desktop/coverage',
  'desktop/java-backend/target',
  'desktop/src-tauri/target',
  'website/.next',
  'website/out',
  'website/coverage',
];
for (const directory of ['desktop', 'website']) {
  for (const entry of await readdir(join(root, directory), { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.tsbuildinfo')) {
      outputs.push(`${directory}/${entry.name}`);
    }
  }
}
const existing = outputs.filter((path) => existsSync(join(root, path)));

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

if (!dryRun && (await Promise.all([1420, 3000, 4319].map(portInUse))).some(Boolean)) {
  console.error('Stop the local previews and Java gateway before cleaning build output.');
  process.exit(1);
}

for (const path of existing) {
  console.log(`${dryRun ? 'Would remove' : 'Removing'} ${path}`);
  if (!dryRun) await rm(join(root, path), { recursive: true, force: true });
}
console.log(dryRun ? 'Dry run complete. No files changed.' : 'Build output cleaned.');
console.log('Source, tests, dependencies, lockfiles, local data, logs, and backups are preserved.');
