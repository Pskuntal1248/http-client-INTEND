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
await p.getByRole('button', { name: 'Explore GraphQL', exact: false }).first().click();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/echo-data');
await p
  .getByRole('tablist', { name: 'Request editor', exact: true })
  .getByRole('tab', { name: 'Body', exact: true })
  .click();
const source = JSON.stringify({
  base: '{{BASE_URL}}',
  uuid: '{{uuid}}',
  again: '{{uuid}}',
  nested: [{ n: 7, ok: true, value: 'before-{{BASE_URL}}' }],
});
await p.getByLabel('GraphQL variables').fill(source);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
const wire = JSON.parse(
  JSON.parse(await p.locator('.code-preview pre').innerText()).body,
).variables;
if (
  wire.base !== 'http://127.0.0.1:4320' ||
  wire.uuid !== wire.again ||
  !wire.uuid.match(/^[0-9a-f-]{36}$/) ||
  wire.nested[0].n !== 7 ||
  !wire.nested[0].ok
)
  throw Error('Wire variables differ');
if ((await p.getByLabel('GraphQL variables').inputValue()) !== source)
  throw Error('Editor overwritten');
await p.screenshot({ path: join(output, 'graphql-variable-echo.png'), fullPage: true });
await p.getByLabel('GraphQL variables').fill('{"id":"{{MISSING}}"}');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.locator('.error-message').filter({ hasText: 'Unresolved variable' }).waitFor();
fs.writeFileSync(
  join(output, 'graphql-variable-results.json'),
  JSON.stringify({
    environmentStringValues: true,
    dynamicStable: true,
    nestedTypes: true,
    editorPreserved: true,
    missingRejected: true,
  }),
);
await b.close();
