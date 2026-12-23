import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1100 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByTitle('Settings', { exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Data and snapshots', exact: true })
  .click();
const dir = join(out, 'request-mirror');
await p.getByLabel('Export directory').fill(dir);
await p.getByRole('button', { name: 'Review directory export', exact: true }).click();
await p.getByRole('button', { name: 'Create reviewed snapshot', exact: true }).waitFor();
await p.getByRole('button', { name: 'Create reviewed snapshot', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('snapshot created'),
);
const files = [];
function walk(path) {
  for (const item of fs.readdirSync(path, { withFileTypes: true })) {
    const child = join(path, item.name);
    if (item.isDirectory()) walk(child);
    else files.push(child);
  }
}
walk(join(dir, 'requests'));
const first = files.find((f) => JSON.parse(fs.readFileSync(f, 'utf8')).id === 'list');
const edited = JSON.parse(fs.readFileSync(first, 'utf8'));
edited.url = 'http://127.0.0.1:4320/echo-query?name=mirror-restored';
fs.writeFileSync(first, JSON.stringify(edited));
const missing = files.find((f) => JSON.parse(fs.readFileSync(f, 'utf8')).id === 'create');
fs.unlinkSync(missing);
await p
  .getByRole('button', { name: 'Read request mirrors into import review', exact: true })
  .click();
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const review = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  review.requests.length !== 5 ||
  review.requests.find((r) => r.id === 'list').url !== edited.url ||
  !review.requests.some((r) => r.id === 'create') ||
  sends
)
  throw Error('Reconcile wrong or implicit send');
await p
  .getByLabel('Merge re-import by exact folder, request name and protocol (no deletes)')
  .check();
await p.getByRole('button', { name: 'Review exact merge changes', exact: true }).click();
await p
  .getByText('Merge reviewed. Any source or workspace change requires review again.', {
    exact: true,
  })
  .waitFor();
await p.screenshot({ path: join(out, 'directory-mirrors-review.png') });
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor({ state: 'hidden' });
await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
if ((await p.getByLabel('Request URL').inputValue()) !== edited.url || sends)
  throw Error('Apply incorrect');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('name=mirror-restored'),
);
if (sends !== 1 || JSON.parse(fs.readFileSync(first, 'utf8')).url !== edited.url)
  throw Error('Unexpected write/network');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('Workspace saved locally'),
);
await p.reload();
await p.getByLabel('Request URL').waitFor();
if ((await p.getByLabel('Request URL').inputValue()) !== edited.url) throw Error('Not persisted');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('name=mirror-restored'),
);
await p.screenshot({ path: join(out, 'directory-mirrors-restored-wire.png') });
await b.close();
