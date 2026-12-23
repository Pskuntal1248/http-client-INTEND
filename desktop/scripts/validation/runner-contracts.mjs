import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'start_request') sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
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
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
await p.locator('details.contract-docs').evaluate((e) => (e.open = true));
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
await p.getByText('Saved contracts', { exact: true }).click();
await p.getByLabel('Require reviewed saved contracts').check();
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByLabel('Exact frozen contract review').waitFor();
if (sends) throw Error('Sent before review');
await p.screenshot({ path: join(out, 'runner-contract-review-dark.png') });
await p.getByRole('button', { name: 'Cancel contract run review', exact: true }).click();
if (sends) throw Error('Cancel sent');
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Approve exact saved contracts', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.getByRole('button', { name: 'Review run report', exact: true }).waitFor();
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
const report = JSON.parse(await p.getByLabel('Review JSON', { exact: true }).inputValue());
if (
  sends !== 1 ||
  report.summary.failed !== 1 ||
  report.requests[0].status !== 200 ||
  report.requests[0].contract.body !== 'violated' ||
  report.requests[0].contract.headers !== 'passed'
)
  throw Error('Contract did not fail200');
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.screenshot({ path: join(out, 'runner-contract-result-light.png') });
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
await p.getByLabel('Stop on HTTP, network or assertion failure').uncheck();
await p.getByText('Repeat and pacing', { exact: true }).click();
await p.getByLabel('Runner repeat count').fill('2');
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Approve exact saved contracts', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.getByRole('button', { name: 'Review run report', exact: true }).waitFor();
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
const continued = JSON.parse(await p.getByLabel('Review JSON', { exact: true }).inputValue());
if (sends !== 3 || continued.summary.failed !== 2 || continued.requests.length !== 2)
  throw Error('Contract continue/repeat failed');
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
await p.getByLabel('Run Project API / Create a project', { exact: true }).check();
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p
  .getByText('Error: Every contract step needs an explicitly saved association', { exact: false })
  .waitFor();
if (
  sends !== 3 ||
  (await p.getByRole('button', { name: 'Approve exact saved contracts', exact: true }).count())
)
  throw Error('Missing later association sent');
await b.close();
