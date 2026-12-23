import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1400 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0;
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['start_request', 'ask_agent'].includes(r.postDataJSON().command)
  )
    sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p
  .getByLabel('Request URL')
  .fill('https://example.com/users/;n=2;label=x?q=UNIQUE_QUERY_SECRET');
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
const spec = {
  openapi: '3.1.0',
  paths: {
    '/users/{id}': {
      get: {
        parameters: [
          {
            in: 'path',
            name: 'id',
            required: true,
            style: 'matrix',
            explode: true,
            schema: {
              type: 'object',
              required: ['n', 'label'],
              additionalProperties: false,
              properties: { n: { type: 'integer', minimum: 1 }, label: { type: 'string' } },
            },
          },
        ],
      },
    },
  },
};
await p.getByLabel('OpenAPI spec file').setInputFiles({
  name: 'path.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(spec)),
});
await p
  .getByRole('button', { name: 'Check selected literal URL path offline', exact: true })
  .click();
await p.getByLabel('Contract report').waitFor();
let r = JSON.parse(await p.getByLabel('Contract report').inputValue());
if (
  r.state !== 'passed' ||
  JSON.stringify(r).includes(';n=2;label=x') ||
  JSON.stringify(r).includes('UNIQUE_QUERY_SECRET') ||
  sends
)
  throw Error('Pathbad');
await p.getByLabel('Contract report').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'openapi-path-matrix-dark.png') });
await p.getByLabel('Request URL').fill('https://example.com/users/;n=0;label=x');
await p
  .getByRole('button', { name: 'Check selected literal URL path offline', exact: true })
  .click();
await p.getByLabel('Contract report').waitFor();
r = JSON.parse(await p.getByLabel('Contract report').inputValue());
if (r.state !== 'violated' || sends) throw Error('Pathviolationmissing');
await p.getByLabel('Contract report').scrollIntoViewIfNeeded();
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1000);
await p.screenshot({ path: join(out, 'openapi-path-matrix-light.png') });
await b.close();
