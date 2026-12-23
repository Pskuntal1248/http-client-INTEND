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
const chunks = [];
p.on('request', (r) => {
  if (/assets\/(import-batch|importers|import-merge|ImportFieldReview)-/.test(r.url()))
    chunks.push(r.url());
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
if (chunks.length) throw Error('Import tooling eagerly loaded');
await p.getByRole('button', { name: 'cURL', exact: true }).click();
await p.getByLabel('Review JSON').fill('curl http://127.0.0.1:4320/projects');
await p.getByRole('button', { name: 'Import into editor', exact: true }).click();
await p.getByText('cURL parsed into editor.', { exact: false }).waitFor();
if (!chunks.some((x) => x.includes('importers-'))) throw Error('cURL parser not loaded on demand');
const collection = {
  info: {
    name: 'Lazy fixture',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  item: [{ name: 'One', request: { method: 'GET', url: 'http://127.0.0.1:4320/projects' } }],
};
fs.writeFileSync(join(output, 'lazy-collection.json'), JSON.stringify(collection));
await p
  .locator('input[type="file"][accept*=".json"]')
  .first()
  .setInputFiles(join(output, 'lazy-collection.json'));
await p.getByRole('dialog').getByText('Review import', { exact: false }).waitFor();
if (!chunks.some((x) => x.includes('import-batch-')))
  throw Error('Batch parsers not loaded on demand');
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p
  .getByRole('dialog')
  .waitFor({ state: 'detached' })
  .catch(() => {});
await p.waitForTimeout(300);
if (!chunks.some((x) => x.includes('import-merge-')))
  throw Error('Merge planner not loaded on demand');
await p.screenshot({ path: join(output, 'lazy-imports-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(300);
await p.screenshot({ path: join(output, 'lazy-imports-light.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'lazy-imports-results.json'),
  JSON.stringify({
    production: true,
    notEager: true,
    curlOnDemand: true,
    batchOnDemand: true,
    mergeOnDemand: true,
    chunks,
  }),
);
await b.close();
