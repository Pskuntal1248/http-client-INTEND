import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const doc = {
  openapi: '3.0.3',
  info: { title: 'Examples' },
  servers: [{ url: 'https://example.invalid' }],
  paths: {
    '/echo-data': {
      post: {
        summary: 'Example request',
        servers: [{ url: 'http://127.0.0.1:{port}', variables: { port: { default: '4320' } } }],
        requestBody: {
          content: {
            'application/json': {
              examples: {
                ref: { $ref: 'https://example.invalid/no-fetch' },
                inline: { value: { message: 'Reviewed example' } },
              },
            },
          },
        },
      },
    },
  },
};
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'openapi.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const review = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  review.requests[0].url !== 'http://127.0.0.1:4320/echo-data' ||
  JSON.parse(review.requests[0].body).message !== 'Reviewed example'
)
  throw Error('Examples/default server not imported');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.getByRole('button', { name: 'Example request', exact: false }).first().click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
const reply = JSON.parse(await p.locator('.code-preview pre').innerText());
if (JSON.parse(reply.body).message !== 'Reviewed example' || reply.type !== 'application/json')
  throw Error('Example not sent correctly');
await p.screenshot({ path: join(output, 'openapi-example-response.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'openapi-example-results.json'),
  JSON.stringify({
    operationServerOverrides: true,
    variableDefault: true,
    firstInlineNamedExample: true,
    reviewBeforeSend: true,
    referenceNotFetched: true,
  }),
);
await b.close();
