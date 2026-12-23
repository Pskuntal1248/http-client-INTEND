import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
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
  info: {
    name: 'Form migration',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [{ key: 'TAG', value: '東京 +&' }],
  item: [
    {
      name: 'Imported form',
      request: {
        method: 'POST',
        url: 'http://127.0.0.1:4320/imported-form',
        body: {
          mode: 'urlencoded',
          urlencoded: [
            { key: 'tag', value: 'one' },
            { key: 'tag', value: '{{TAG}}' },
            { key: 'disabled', value: 'NOT_SENT', disabled: true },
          ],
        },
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
await p.screenshot({ path: join(out, 'postman-form-review-dark.png') });
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.locator('.tree-request').filter({ hasText: 'Imported form' }).dblclick();
if (!(await p.getByLabel('Request URL').inputValue()).includes('imported-form'))
  throw Error('Wrong selected request');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('HTTP body mode').waitFor();
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let i = 0; i < 14; i++) await p.keyboard.press('ArrowDown');
await p.screenshot({ path: join(out, 'postman-form-body-dark.png') });
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByText('formReceived', { exact: false }).waitFor();
const wire = JSON.parse(fs.readFileSync(join(out, 'imported-form-wire.json'), 'utf8'));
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
await p.screenshot({ path: join(out, 'postman-form-body-light.png') });
doc.item[0].name = 'Imported multipart';
doc.item[0].request.body = { mode: 'formdata', formdata: doc.item[0].request.body.urlencoded };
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
await p.screenshot({ path: join(out, 'postman-multipart-light.png') });
await p.getByText('Prepare bug report', { exact: true }).click();
await p.getByRole('button', { name: 'Prepare runnable companion', exact: true }).click();
const companion = await p.getByLabel('Review runnable companion').inputValue();
if (companion.includes('NOT_SENT') || companion.includes('東京') || companion.includes('{{TAG}}'))
  throw Error('Privateformleak');
const file = join(out, 'form-reproduce.py');
fs.writeFileSync(file, companion);
const runtime = JSON.parse(
  execFileSync('python3', ['scripts/validation/form-companion-runtime.py', file], {
    encoding: 'utf8',
  }),
);
if (!runtime.invalidNoTraffic) throw Error('Runtimefailed');
await p.getByLabel('Review runnable companion').focus();
await p.getByLabel('Review runnable companion').press('Control+Home');
await p.getByLabel('Review runnable companion').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'form-companion-light.png') });
await p.getByLabel('Switch to dark theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'form-companion-dark.png') });
if (sends !== 2) throw Error('UnexpectedGUItraffic');
await b.close();
