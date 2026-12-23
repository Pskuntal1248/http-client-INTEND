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
  if (/assets\/(AppearanceEditor|SafetyPreview|WorkflowPreview)-/.test(r.url()))
    chunks.push(r.url());
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
if (chunks.length) throw Error('Optional panel eagerly loaded');
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p.getByLabel('Appearance JSON').waitFor();
if (!chunks.some((x) => x.includes('AppearanceEditor-'))) throw Error('Appearance not lazy loaded');
await p.getByRole('button', { name: 'Close dialog', exact: true }).click();
await p.getByRole('button', { name: 'Preview request + response designs', exact: true }).click();
await p.waitForTimeout(300);
if (!chunks.some((x) => x.includes('WorkflowPreview-')))
  throw Error('Workflow not loaded on demand');
fs.writeFileSync(
  join(output, 'lazy-panels-results.json'),
  JSON.stringify({
    production: true,
    notEager: true,
    appearanceOnDemand: true,
    workflowOnDemand: true,
    chunks,
  }),
);
await b.close();
