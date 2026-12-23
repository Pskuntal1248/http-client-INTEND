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
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/header-contract');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(1200);
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
const spec = {
  openapi: '3.1.0',
  paths: {
    '/headers': {
      get: {
        responses: {
          200: {
            headers: {
              'X-Numbers': {
                required: true,
                schema: { type: 'array', items: { type: 'integer', minimum: 1 }, minItems: 3 },
              },
              'X-Pairs': {
                explode: true,
                schema: {
                  type: 'object',
                  properties: { first: { type: 'integer' }, enabled: { type: 'boolean' } },
                  required: ['first', 'enabled'],
                  additionalProperties: false,
                },
              },
              'X-Nested': { schema: { type: 'array', items: { type: 'object' } } },
            },
          },
        },
      },
    },
  },
};
await p.getByLabel('OpenAPI spec file').setInputFiles({
  name: 'contract.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(spec)),
});
await p.waitForTimeout(500);
console.log(await p.locator('[aria-label="Local OpenAPI contract"]').innerText());
await p.screenshot({ path: join(out, 'contract-debug.png') });
await p.getByRole('button', { name: 'Check response headers offline', exact: true }).waitFor();
await p.getByRole('button', { name: 'Check response headers offline', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="Contract report"]')?.value.includes('incomplete'),
);
const report = JSON.parse(await p.getByLabel('Contract report').inputValue());
if (
  report.state !== 'incomplete' ||
  report.operation !== 'GET /headers' ||
  report.headers[0].state !== 'passed' ||
  report.headers[1].state !== 'passed' ||
  report.headers[2].state !== 'incomplete' ||
  sends !== 1
)
  throw Error('Bad contract or implicit request');
if (JSON.stringify(report).includes('private-nested')) throw Error('Raw response exposed');
await p.getByLabel('Contract report').scrollIntoViewIfNeeded();
await p.getByLabel('Contract report').focus();
await p.getByLabel('Contract report').press('Control+End');
await p.waitForTimeout(350);
await p.screenshot({ path: join(out, 'contract-structured-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(350);
await p.screenshot({ path: join(out, 'contract-structured-light.png') });
await p.getByLabel('Contract report').fill(JSON.stringify({ ...report, reviewed: true }, null, 2));
const [download] = await Promise.all([
  p.waitForEvent('download'),
  p.getByRole('button', { name: 'Download reviewed contract report', exact: true }).click(),
]);
await download.saveAs(join(out, 'contract-report.json'));
if (!JSON.parse(fs.readFileSync(join(out, 'contract-report.json'))).reviewed)
  throw Error('Reviewed report differs');
fs.writeFileSync(
  join(out, 'contract-results.json'),
  JSON.stringify({
    actualResponse: true,
    localRef: true,
    explicitOneSend: sends,
    editableReport: true,
  }),
);
await b.close();
