import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0;
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['start_request', 'ask_agent'].includes(r.postDataJSON().command)
  )
    sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('Request body', { exact: true }).fill('local-body-stays');
await p.keyboard.press('Control+s');
await p.waitForTimeout(200);
const w = JSON.parse(fs.readFileSync(join(out, 'data', 'workspace-v3.json'), 'utf8'));
w.requests = w.requests
  .filter((r) => r.id === 'list')
  .map((r) => ({
    ...r,
    id: 'incoming-new-id',
    url: 'http://127.0.0.1:4320/incoming',
    body: 'incoming-body-not-chosen',
  }));
const importer = p.locator('.section-explorer input[type=file][accept]').first();
await importer.setInputFiles({
  name: 'incoming.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(w)),
});
await p.getByRole('dialog').waitFor();
await p
  .getByLabel('Merge re-import by exact folder, request name and protocol (no deletes)', {
    exact: true,
  })
  .check();
await p.getByRole('button', { name: 'Review exact merge changes', exact: true }).click();
await p.getByLabel('Use incoming Project API/List projects body', { exact: true }).waitFor();
if (
  !(await p.getByLabel('Use incoming Project API/List projects body', { exact: true }).isChecked())
)
  throw Error('Incoming not default');
await p.getByLabel('Use incoming Project API/List projects body', { exact: true }).uncheck();
await p
  .getByLabel('Use incoming Project API/List projects body', { exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'field-merge-review.png') });
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.getByRole('dialog').waitFor({ state: 'hidden' });
if ((await p.getByLabel('Request URL').inputValue()) !== 'http://127.0.0.1:4320/incoming')
  throw Error('Incoming URL not selected');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
if ((await p.getByLabel('Request body', { exact: true }).inputValue()) !== 'local-body-stays')
  throw Error('Existing body overwritten');
await p.keyboard.press('Control+s');
await p.waitForTimeout(200);
const saved = JSON.parse(fs.readFileSync(join(out, 'data', 'workspace-v3.json'), 'utf8'));
if (saved.requests.length !== 5 || saved.requests[0].id !== 'list' || sends)
  throw Error('Merge changed IDs/count or sent');
await b.close();
