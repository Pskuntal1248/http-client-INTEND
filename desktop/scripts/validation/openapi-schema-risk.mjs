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
let network = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && /start_request|ask_agent/.test(r.postData() || '')) network++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
const panel = p.locator('.openapi-diff');
await panel.locator('summary').click();
const spec = (v) =>
  JSON.stringify({
    openapi: '3.1.0',
    paths: {
      '/projects': {
        get: {
          responses: {
            200: {
              content: {
                'application/json': {
                  schema: { type: 'object', properties: { PRIVATE_FIELD: { enum: [v] } } },
                },
              },
            },
          },
        },
      },
    },
  });
await p.getByLabel('Before OpenAPI spec', { exact: true }).setInputFiles({
  name: 'before.json',
  mimeType: 'application/json',
  buffer: Buffer.from(spec('PRIVATE_BEFORE')),
});
await p.getByText('before: before.json loaded locally', { exact: true }).waitFor();
await p.getByLabel('After OpenAPI spec', { exact: true }).setInputFiles({
  name: 'after.json',
  mimeType: 'application/json',
  buffer: Buffer.from(spec('PRIVATE_AFTER')),
});
await p.getByText('after: after.json loaded locally', { exact: true }).waitFor();
await p.getByLabel('OpenAPI comparison kind').selectOption('risk');
await p.getByRole('button', { name: 'Compare specs offline', exact: true }).click();
const area = p.getByLabel('OpenAPI change-risk review', { exact: true });
await area.waitFor();
const text = await area.inputValue();
if (
  text.includes('PRIVATE_') ||
  !text.includes('response-body-schema-constraint-changed-review-required') ||
  !text.includes('"state": "incomplete"')
)
  throw Error('Wrong review ' + text);
await area.scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'schema-risk-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await area.scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'schema-risk-light.png') });
await p.getByLabel('OpenAPI comparison kind').selectOption('structural');
if (await area.count()) throw Error('Stale risk remains');
if (network) throw Error('Offline review sent');
fs.writeFileSync(
  join(out, 'schema-risk-results.json'),
  JSON.stringify({
    offline: true,
    schemaHint: true,
    privateValuesAndNamesOmitted: true,
    explicitIncomplete: true,
    staleModeClears: true,
  }),
);
await b.close();
