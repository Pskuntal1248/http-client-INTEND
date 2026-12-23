import { chromium } from 'playwright-core';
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
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
const spec = {
  openapi: '3.1.0',
  paths: {
    '/projects': {
      get: {
        responses: {
          200: {
            headers: { 'X-Request-Id': { required: true, schema: { type: 'string' } } },
            content: {
              'application/json': {
                schema: { type: 'object', required: ['missing_fixture_property'] },
              },
            },
          },
        },
      },
    },
  },
};
await p.getByLabel('OpenAPI spec file').setInputFiles({
  name: 'contract.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(spec)),
});
await p.getByRole('button', { name: 'Save selected contract locally', exact: true }).click();
await p
  .getByText(
    'Contract saved locally for this request. Specs may contain private examples. No request/model call.',
    { exact: true },
  )
  .waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByLabel('Runner scope').selectOption('selected');
await p.getByLabel('Run Project API / List projects', { exact: true }).check();
await p.getByLabel('Run Other folder / Create a project', { exact: true }).check();
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p
  .getByRole('button', { name: 'Audit retained runs with saved contracts', exact: true })
  .waitFor();
if (sends !== 2) throw Error('Wrongrunnercount');
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/edited-not-sent');
await p
  .getByRole('button', { name: 'Audit retained runs with saved contracts', exact: true })
  .click();
await p.getByLabel('Review JSON').waitFor();
const report = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  report.runs.length !== 2 ||
  report.runs[0].body.state !== 'violated' ||
  report.runs[0].headers.state !== 'passed' ||
  report.runs[1].state !== 'not-associated' ||
  report.runs[0].contractSha256.length !== 64 ||
  JSON.stringify(report).includes('INTEND Workspace') ||
  JSON.stringify(report).includes('assertionDraft') ||
  sends !== 2
)
  throw Error('Auditwrong/currenteditorused/private/send');
await p.screenshot({ path: join(out, 'contract-audit-review.png') });
await b.close();
