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
let starts = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'start_request') starts++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const doc = {
  type: 'collection.insomnia.rest/5.0',
  name: 'Header key import',
  collection: [
    {
      name: 'Outer folder',
      authentication: {
        type: 'apikey',
        key: 'X-Custom-Credential',
        value: 'fixture-custom-key',
        addTo: 'header',
      },
      children: [
        {
          name: 'Inner disabled helper',
          authentication: { type: 'bearer', token: 'unused', disabled: true },
          children: [
            {
              name: 'Imported key request',
              method: 'GET',
              url: 'http://127.0.0.1:4320/postman-auth-check',
              authentication: {},
            },
          ],
        },
      ],
    },
  ],
};
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'insomnia-key.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const w = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  w.requests[0].auth.kind !== 'apiKey' ||
  w.requests[0].auth.headerName !== 'X-Custom-Credential' ||
  starts
)
  throw Error('Wrong import/no-send');
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.locator('.tree-request').filter({ hasText: 'Imported key request' }).dblclick();
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.screenshot({ path: join(out, 'insomnia-inherited-key-dark.png') });
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.locator('.response-view').getByText('true', { exact: false }).waitFor();
if (starts !== 1) throw Error('extra traffic');
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'insomnia-inherited-key-light.png') });
await p.keyboard.press('Control+s');
await p.waitForTimeout(500);
if (fs.readFileSync(join(out, 'data', 'workspace-v3.json'), 'utf8').includes('fixture-custom-key'))
  throw Error('Saved key');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.tree-request').filter({ hasText: 'Imported key request' }).dblclick();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByText('Enter authentication secret for this session', { exact: false }).waitFor();
if (starts !== 2) throw Error('Wrong attempts');
await p.screenshot({ path: join(out, 'insomnia-inherited-key-reentry-light.png') });
await b.close();
