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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/projects');
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
await p.getByText('API contract', { exact: true }).click();
const spec = {
  openapi: '3.1.0',
  paths: {
    '/projects': {
      get: {
        parameters: [
          {
            name: 'missing-contract-parameter',
            in: 'query',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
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
await p.getByRole('button', { name: 'Check raw editor request offline', exact: true }).waitFor();
await p.getByRole('button', { name: 'Check raw editor request offline', exact: true }).click();
await p.waitForTimeout(1000);
console.log(await p.locator('[aria-label="Local OpenAPI contract"]').innerText());
console.log(await p.getByLabel('Contract report').inputValue());
await p.waitForFunction(() =>
  document.querySelector('[aria-label="Contract report"]')?.value.includes('violated'),
);
const report = JSON.parse(await p.getByLabel('Contract report').inputValue());
if (
  report.state !== 'violated' ||
  report.operation !== 'GET /projects' ||
  report.checks[0].state !== 'violated' ||
  sends !== 0
)
  throw Error('Bad contract or implicit request');
if (JSON.stringify(report).includes('fixture-001')) throw Error('Raw response exposed');
await p.getByLabel('Contract report').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'contract-request.png') });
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
  JSON.stringify({ actualEditor: true, zeroSends: sends, editableReport: true }),
);
await b.close();
