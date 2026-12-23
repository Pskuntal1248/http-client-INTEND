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
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-metrics')?.textContent.includes('complete'),
);
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
const spec = {
  openapi: '3.1.0',
  paths: {
    '/projects': {
      get: {
        responses: {
          200: {
            content: {
              'APPLICATION/*': { schema: false },
              'application/*': { schema: false },
              'application/json': { schema: { type: 'object' } },
            },
          },
        },
      },
    },
  },
};
const load = async () => {
  await p.getByLabel('OpenAPI spec file').setInputFiles({
    name: 'media.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(spec)),
  });
  await p.getByRole('button', { name: 'Check completed response', exact: true }).click();
  await p.getByLabel('Contract report').waitFor();
};
await load();
let report = JSON.parse(await p.getByLabel('Contract report').inputValue());
if (report.state !== 'passed' || report.selectedMedia !== 'application/json' || sends !== 1)
  throw Error('Most specific exact failed');
await p.getByLabel('Contract report').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'contract-media-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1000);
await p.screenshot({ path: join(out, 'contract-media-light.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/media-conflict');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-metrics')?.textContent.includes('complete'),
);
await p.getByRole('button', { name: 'Check completed response', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="Contract report"]')?.value.includes('incomplete'),
);
report = JSON.parse(await p.getByLabel('Contract report').inputValue());
if (
  !/Conflicting|unsupported response media/.test(report.message) ||
  (await p.getByLabel('Contract assertion draft').count()) ||
  sends !== 2
)
  throw Error('Ambiguous response guessed or draft retained');
await p.getByLabel('Contract report').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'contract-media-conflict-light.png') });
await b.close();
