import { chromium } from 'playwright-core';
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
  if (
    r.url().endsWith('/command') &&
    ['start_request', 'ask_agent'].includes(r.postDataJSON().command)
  )
    sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
const spec = {
  openapi: '3.1.0',
  paths: {
    '/projects': {
      get: {
        responses: { 200: { content: { 'application/json': { schema: { type: 'object' } } } } },
      },
    },
  },
};
await p.getByLabel('OpenAPI spec file').setInputFiles({
  name: 'contract.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(spec)),
});
await p.getByRole('button', { name: 'Save selected contract locally', exact: true }).waitFor();
await p.getByRole('button', { name: 'Save selected contract locally', exact: true }).click();
await p
  .getByText(
    'Contract saved locally for this request. Specs may contain private examples. No request/model call.',
    { exact: true },
  )
  .waitFor();
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
if (await p.getByLabel('Contract operation').count())
  throw Error('Automatically loaded private spec');
await p.getByRole('button', { name: 'Load saved local contract', exact: true }).click();
await p.getByLabel('Contract operation').waitFor();
if (!(await p.getByLabel('Contract operation').innerText()).includes('GET /projects'))
  throw Error('Wrong persisted operation');
await p
  .getByRole('button', { name: 'Save selected contract locally', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'contract-saved.png') });
await p.getByRole('button', { name: 'Delete saved contract', exact: true }).click();
await p
  .getByText('Saved association deleted. Current session selection retained.', { exact: true })
  .waitFor();
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByRole('button', { name: 'Load saved local contract', exact: true }).click();
await p.getByText('No saved contract association for this request.', { exact: true }).waitFor();
if (sends) throw Error('Contract persistence caused network execution');
await b.close();
