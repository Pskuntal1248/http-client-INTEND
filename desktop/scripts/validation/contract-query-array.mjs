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
await p.getByRole('button', { name: 'Add row', exact: false }).first().click();
await p.getByPlaceholder('Key', { exact: true }).last().fill('ids');
await p.getByLabel('Value', { exact: true }).last().fill('1');
await p.getByRole('button', { name: 'Add row', exact: false }).first().click();
await p.getByPlaceholder('Key', { exact: true }).last().fill('ids');
await p.getByLabel('Value', { exact: true }).last().fill('2');
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
const spec = {
  openapi: '3.1.0',
  paths: {
    '/projects': {
      get: {
        parameters: [
          {
            name: 'ids',
            in: 'query',
            required: true,
            schema: { type: 'array', minItems: 3, items: { type: 'integer', minimum: 1 } },
          },
        ],
      },
    },
  },
};
const load = async () => {
  await p.getByLabel('OpenAPI spec file').setInputFiles({
    name: 'contract.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(spec)),
  });
  await p.getByRole('button', { name: 'Check raw editor request offline', exact: true }).click();
  await p.getByLabel('Contract report').waitFor();
  return JSON.parse(await p.getByLabel('Contract report').inputValue());
};
let report = await load();
if (
  report.state !== 'violated' ||
  report.checks[0].serialization !== 'query-form-exploded-editor-rows' ||
  sends
)
  throw Error('Array failed/no implicit send');
await p.getByLabel('Contract report').focus();
await p.getByLabel('Contract report').press('Control+End');
await p.screenshot({ path: join(out, 'contract-query-array-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'contract-query-array-light.png') });
spec.paths['/projects'].get.parameters[0].schema.minItems = 2;
report = await load();
if (report.state !== 'passed' || sends) throw Error('Validarrayfailed');
spec.paths['/projects'].get.parameters[0].explode = false;
report = await load();
if (report.state !== 'incomplete' || sends) throw Error('Nonexplodedarraypassed');
await b.close();
