import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const doc = {
  info: {
    name: 'Query fidelity',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [{ key: 'TERM', value: '雪 +&=' }],
  item: [
    {
      name: 'Structured query',
      request: {
        method: 'GET',
        url: {
          raw: 'http://127.0.0.1:4320/echo-query?q=stale&omit=private',
          query: [
            { key: 'q', value: '{{TERM}}' },
            { key: 'q', value: '' },
            { key: 'omit', value: 'private', disabled: true },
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
    name: 'queries.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const review = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (review.requests[0].url.includes('?') || review.requests[0].params[2].enabled)
  throw Error('Review query fidelity');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.getByRole('button', { name: 'Structured query', exact: false }).first().click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
const reply = JSON.parse(await p.locator('.code-preview pre').innerText());
if (reply.path !== '/echo-query?q=%E9%9B%AA%20%2B%26%3D&q=')
  throw Error('Wrong actual query ' + reply.path);
await p.screenshot({ path: join(output, 'postman-query-echo.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'postman-query-results.json'),
  JSON.stringify({
    disabledOmitted: true,
    noRawDuplicates: true,
    repeatedOrder: true,
    templateBeforeEncoding: true,
    unicodeEscaped: true,
    actualJavaWire: true,
  }),
);
await b.close();
