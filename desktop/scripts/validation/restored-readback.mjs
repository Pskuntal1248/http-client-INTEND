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
const root = join(out, 'mirror');
await p.getByLabel('Export directory').fill(root);
await p.getByRole('button', { name: 'Review directory export', exact: true }).click();
await p.getByRole('button', { name: 'Create reviewed snapshot', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('snapshot created'),
);
const file = join(root, 'workspace.json'),
  w = JSON.parse(fs.readFileSync(file, 'utf8'));
w.requests[0].name = 'Readback edited request';
fs.writeFileSync(file, JSON.stringify(w));
const before = fs.readFileSync(file, 'utf8');
await p
  .getByRole('button', { name: 'Read directory workspace into import review', exact: true })
  .click();
await p.getByRole('dialog', { name: 'Review import', exact: true }).waitFor();
const review = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (review.requests[0].name !== 'Readback edited request' || sends)
  throw Error('Readbackwrong/sent');
await p.screenshot({ path: join(out, 'readback-review.png') });
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
if (await p.locator('.collection-request').count()) {
}
await p.getByTitle('Settings', { exact: true }).click();
await p
  .getByRole('button', { name: 'Read directory workspace into import review', exact: true })
  .click();
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.modal-feedback')?.textContent.includes('already exists'),
);
const reviewed = JSON.parse(await p.getByLabel('Review JSON').inputValue());
reviewed.requests = reviewed.requests.map((r) => ({ ...r, id: 'readback-' + r.id }));
await p.getByLabel('Review JSON').fill(JSON.stringify(reviewed, null, 2));
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
const saved = JSON.parse(fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8'));
if (
  !saved.requests.some((r) => r.name === 'Readback edited request') ||
  sends ||
  fs.readFileSync(file, 'utf8') !== before
)
  throw Error('Importmissing/network/sourcechanged');
await p.screenshot({ path: join(out, 'readback-result.png') });
await b.close();
