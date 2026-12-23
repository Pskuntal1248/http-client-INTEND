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
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: /Tests/ }).click();
await p.getByLabel('Assertion target').fill('/data');
await p.locator('.assertion-row .intend-select').click();
await p.getByRole('option', { name: 'schema', exact: true }).click();
await p
  .getByLabel('Expected schema')
  .fill(
    '{"type":"array","if":{"minItems":1},"then":{"items":{"dependentSchemas":{"id":{"required":["missing-dependent-field"]}}}},"else":true}',
  );
await p.keyboard.press('Control+s');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByTitle('Runner', { exact: true }).click();
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.getByRole('button', { name: 'Review run report', exact: true }).waitFor();
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
const r = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  r.requests.length !== 1 ||
  r.summary.failed !== 1 ||
  r.requests[0].failures[0].state !== 'violated'
)
  throw Error('Schema runner failure missing');
if (JSON.stringify(r).includes('expected') || JSON.stringify(r).includes('INTEND Workspace'))
  throw Error('Raw data/schema leaked');
await p.screenshot({ path: join(out, 'schema-conditional-report.png') });
fs.writeFileSync(
  join(out, 'schema-results.json'),
  JSON.stringify({ persisted: true, runnerStops: true, diagnostics: true, reportPrivacy: true }),
);
await b.close();
