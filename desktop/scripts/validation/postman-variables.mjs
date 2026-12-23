import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const doc = {
  info: {
    name: 'Imported variables',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [
    { key: 'BASE_URL', value: 'http://127.0.0.1:4320' },
    { key: 'TOKEN', value: 'fixture-import-secret' },
  ],
  item: [
    {
      name: 'Variable request',
      request: {
        method: 'GET',
        url: '{{BASE_URL}}/projects',
        header: [{ key: 'X-Variable', value: '{{TOKEN}}' }],
      },
    },
  ],
};
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'collection.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByLabel('Review JSON').waitFor();
const review = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (!review.environments[0].values[1].secret) throw Error('Secret not marked');
if ((await p.locator('.tree-request').count()) !== 5) throw Error('Imported before review');
await p.screenshot({ path: join(output, 'postman-variable-review.png'), fullPage: true });
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.getByRole('button', { name: 'Variable request', exact: false }).first().click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Workspace saved locally'),
);
const text = fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'),
  saved = JSON.parse(text);
if (text.includes('fixture-import-secret')) throw Error('Secret persisted');
const request = saved.requests.find((x) => x.name === 'Variable request'),
  env = saved.environments.find((x) => x.id === request.environmentId);
if (env?.values[0].value !== 'http://127.0.0.1:4320' || env.values[1].value !== '')
  throw Error('Binding/secret redaction failed');
fs.writeFileSync(
  join(output, 'postman-variable-results.json'),
  JSON.stringify({
    reviewRequired: true,
    variablesUsable: true,
    binding: true,
    secretRedaction: true,
  }),
);
await b.close();
