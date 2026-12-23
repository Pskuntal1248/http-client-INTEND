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
p.on('dialog', (d) => d.accept());
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(1200);
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
const spec = {
  openapi: '3.1.0',
  paths: {
    '/projects': {
      get: {
        responses: {
          200: {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Response' } } },
          },
        },
      },
    },
  },
  components: { schemas: { Response: { type: 'object', required: ['missing-contract-key'] } } },
};
await p.getByLabel('OpenAPI spec file').setInputFiles({
  name: 'contract.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(spec)),
});
await p.getByRole('button', { name: 'Check completed response', exact: true }).click();
await p.getByLabel('Contract assertion draft').waitFor();
await p.getByLabel('Contract assertion draft').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'schema-draft-review.png') });
await p.getByRole('button', { name: 'Apply reviewed schema test to editor', exact: true }).click();
if (sends !== 1) throw Error('Implicit send during draft');
await p.keyboard.press('Control+s');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: /Tests/ }).click();
if (
  !(await p.getByLabel('Expected schema').inputValue()).includes(
    '#/$defs/contractRoot/components/schemas/Response',
  )
)
  throw Error('Reference bundle lost');
await p.getByTitle('Runner', { exact: true }).click();
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
const report = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  report.requests.length !== 1 ||
  report.summary.failed !== 1 ||
  report.requests[0].failures[0].state !== 'violated' ||
  sends !== 2
)
  throw Error('Generated schema runner mismatch');
await p.screenshot({ path: join(out, 'schema-draft-runner.png') });
fs.writeFileSync(
  join(out, 'schema-draft-results.json'),
  JSON.stringify({
    exactTwoSends: true,
    reviewApply: true,
    bundleReload: true,
    runnerFailure: true,
  }),
);
await b.close();
