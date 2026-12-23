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
let start = 0,
  polls = 0,
  apis = 0;
p.on('request', (r) => {
  const body = r.postData() || '';
  if (r.url().endsWith('/command')) {
    if (body.includes('device_oauth_start')) start++;
    if (body.includes('device_oauth_poll')) polls++;
    if (body.includes('start_request')) apis++;
  }
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type', { exact: true }).click();
await p.getByRole('option', { name: 'OAuth 2.0 client credentials', exact: true }).click();
await p.getByLabel('OAuth token endpoint').fill('http://127.0.0.1:4320/device-token');
await p.getByLabel('OAuth client ID').fill('fixture-public-client');
await p.getByLabel('OAuth device endpoint').fill('http://127.0.0.1:4320/device-auth');
p.once('dialog', async (d) => d.dismiss());
await p.getByRole('button', { name: 'Start reviewed device authorization', exact: true }).click();
if (start) throw Error('Decline sent');
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Start reviewed device authorization', exact: true }).click();
await p.getByLabel('Device user code').waitFor();
if ((await p.getByLabel('Device user code').inputValue()) !== 'TEST-CODE' || polls || apis)
  throw Error('Device responsewrong/automaticpoll');
await p
  .getByRole('button', { name: 'Poll device authorization once', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'device-code.png') });
await p.waitForTimeout(1100);
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Poll device authorization once', exact: true }).click();
await p.waitForTimeout(500);
if (
  !(await p
    .locator('.device-oauth')
    .innerText()
    .then((s) => s.includes('authorized'))) ||
  polls !== 1 ||
  apis
)
  throw Error('Pollfailed/implicitAPI');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
const saved = fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8');
if (saved.includes('fixture-device-hidden') || saved.includes('fixture-device-bearer'))
  throw Error('Device secrets saved');
await b.close();
