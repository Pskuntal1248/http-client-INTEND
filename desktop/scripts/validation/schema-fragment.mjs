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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/recursive-fixture');
await p
  .locator('.request-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.getByLabel('Assertion target', { exact: true }).fill('body');
await p.locator('.assertion-row .intend-select').click();
await p.getByRole('option', { name: 'schema', exact: true }).click({ force: true });
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowDown');
await p.getByLabel('Expected schema', { exact: true }).fill(
  JSON.stringify({
    $defs: {
      'check space': {
        allOf: [
          {
            type: 'object',
            required: ['name'],
            properties: {
              name: { type: 'string' },
              children: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['name'],
                  properties: { name: { type: 'string' } },
                },
              },
            },
          },
        ],
      },
    },
    $ref: '#/$defs/check%20space/allOf/0',
  }),
);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-metrics')?.textContent.includes('complete'),
);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('schema passed'),
);
if (await p.locator('.test-results .bad').count()) throw Error('Valid recursive child failed');
await p.screenshot({ path: join(out, 'schema-fragment-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'schema-fragment-light.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/recursive-invalid');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(1200);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('$/children/0/name'),
);
if (!(await p.locator('.response-view').textContent()).includes('violated'))
  throw Error('Invalid recursive child passed');
await p.screenshot({ path: join(out, 'schema-fragment-violation-light.png') });
await p.getByLabel('Expected schema', { exact: true }).fill(JSON.stringify({ $ref: '#' }));
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(1000);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('incomplete'),
);
if (await p.locator('.test-results .good').count()) throw Error('Same-instance cycle passed');
await b.close();
