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
p.on('dialog', (d) => d.accept());
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const doc = {
  resources: [
    { _id: 'w', _type: 'workspace', name: 'Form migration' },
    {
      _id: 'r',
      _type: 'request',
      parentId: 'w',
      name: 'Imported form',
      authentication: { type: 'basic', username: 'fixture-user', password: 'fixture-pass' },
      method: 'POST',
      url: 'http://127.0.0.1:4320/imported-form',
      body: {
        mimeType: 'application/x-www-form-urlencoded',
        params: [
          { name: 'tag', value: 'one' },
          { name: 'tag', value: '東京 +&' },
          { name: 'disabled', value: 'NOT_SENT', disabled: true },
        ],
      },
    },
  ],
};
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'form.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const preview = JSON.parse(await p.getByLabel('Review JSON', { exact: true }).inputValue());
if (preview.requests[0].bodyMode !== 'urlencoded' || preview.requests[0].form.length !== 3 || sends)
  throw Error('Wrong form review');
await p.screenshot({ path: join(out, 'import-form-review-dark.png') });
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.locator('.tree-request').filter({ hasText: 'Imported form' }).dblclick();
if (!(await p.getByLabel('Request URL').inputValue()).includes('imported-form'))
  throw Error('Wrong selected request');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('HTTP body mode').waitFor();
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let i = 0; i < 14; i++) await p.keyboard.press('ArrowDown');
await p.screenshot({ path: join(out, 'import-form-body-dark.png') });
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByText('formReceived', { exact: false }).waitFor();
const wire = JSON.parse(fs.readFileSync(join(out, 'imported-form-wire.json'), 'utf8'));
if (wire.authorization !== 'Basic ' + Buffer.from('fixture-user:fixture-pass').toString('base64'))
  throw Error('Basic wire mismatch');
const entries = [...new URLSearchParams(wire.body)];
if (
  JSON.stringify(entries) !==
    JSON.stringify([
      ['tag', 'one'],
      ['tag', '東京 +&'],
    ]) ||
  !wire.type.startsWith('application/x-www-form-urlencoded') ||
  sends !== 1
)
  throw Error('Form wire mismatch');
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
if (
  (await p.locator('.form-body>p').evaluate((el) => getComputedStyle(el).color)) !==
  'rgb(64, 64, 71)'
)
  throw Error('Low contrast form help');
await p.screenshot({ path: join(out, 'import-form-body-light.png') });
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.screenshot({ path: join(out, 'insomnia-basic-light.png') });
doc.resources[1].authentication = { type: 'bearer', token: 'fixture-token', prefix: 'Bearer' };
doc.resources[1].name = 'Imported multipart';
doc.resources[1].body.mimeType = 'multipart/form-data';
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'multipart.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
if (sends !== 1) throw Error('Import sent traffic');
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.locator('.tree-request').filter({ hasText: 'Imported multipart' }).dblclick();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByText('formReceived', { exact: false }).waitFor();
await p.waitForTimeout(500);
const multi = JSON.parse(fs.readFileSync(join(out, 'imported-form-wire.json'), 'utf8'));
if (multi.authorization !== 'Bearer fixture-token') throw Error('Bearer wire mismatch');
if (
  !multi.type.startsWith('multipart/form-data; boundary=') ||
  !multi.body.includes('東京 +&') ||
  multi.body.includes('NOT_SENT') ||
  multi.body.match(/name="tag"/g)?.length !== 2 ||
  sends !== 2
)
  throw Error('Multipart wire mismatch');
if (
  (await p.locator('.form-body>p').evaluate((el) => getComputedStyle(el).color)) !==
  'rgb(64, 64, 71)'
)
  throw Error('Low contrast multipart help');
await p.screenshot({ path: join(out, 'import-multipart-light.png') });
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Switch to dark theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'insomnia-bearer-dark.png') });
fs.writeFileSync(
  join(out, 'import-form-results.json'),
  JSON.stringify({
    reviewBeforeApply: true,
    noImportTraffic: true,
    orderedDuplicateUnicodeFields: true,
    disabledExcluded: true,
    explicitSend: true,
    textOnlyMultipartWire: true,
  }),
);
await b.close();
