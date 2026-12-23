import { chromium } from 'playwright-core';
import fs from 'node:fs';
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
p.on('dialog', (d) => d.accept());
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && /workflow_start|start_request/.test(r.postData() || ''))
    sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByRole('button', { name: 'Visual workflows', exact: true }).click();
await p.getByText('Definition, saved scenarios and run controls', { exact: true }).click();
const plan = {
  version: 1,
  name: 'First reusable scenario',
  entry: 'first',
  maxSteps: 4,
  nodes: [
    {
      id: 'first',
      requestId: 'list',
      repeat: 1,
      retries: 0,
      delayMs: 0,
      onSuccess: '',
      onFailure: '',
      condition: { kind: 'always' },
    },
  ],
};
await p.getByLabel('Reusable graph definition').fill(JSON.stringify(plan, null, 2));
await p.getByRole('button', { name: 'Refresh scenario library', exact: true }).click();
await p.getByRole('button', { name: 'Save new library scenario', exact: true }).click();
await p.getByText('Scenario stored in project library;no request sent.', { exact: true }).waitFor();
const select = p.getByLabel('Saved scenario library'),
  first = await select.inputValue();
await select.selectOption('');
plan.name = 'Second reusable scenario';
await p.getByLabel('Reusable graph definition').fill(JSON.stringify(plan, null, 2));
await p.getByRole('button', { name: 'Save new library scenario', exact: true }).click();
await p.waitForFunction(
  () => document.querySelector('[aria-label="Saved scenario library"]')?.options.length === 3,
);
await select.selectOption(first);
await p.getByRole('button', { name: 'Load selected library scenario', exact: true }).click();
await p
  .getByText('Library definition loaded for review only. Request IDs resolve fresh;no execution.', {
    exact: true,
  })
  .waitFor();
if (
  JSON.parse(await p.getByLabel('Reusable graph definition').inputValue()).name !==
    'First reusable scenario' ||
  sends
)
  throw Error('Load mismatch/traffic');
await p.locator('.scenario-library').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'scenario-library-dark.png') });
await p.getByRole('button', { name: 'Delete selected library scenario', exact: true }).click();
await p.getByText('Saved library entry deleted;editor unchanged.', { exact: true }).waitFor();
if (
  JSON.parse(await p.getByLabel('Reusable graph definition').inputValue()).name !==
    'First reusable scenario' ||
  sends
)
  throw Error('Delete changed editor/traffic');
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.locator('.scenario-library').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'scenario-library-light.png') });
const saved = JSON.parse(fs.readFileSync(join(out, 'data/workflow-library.json'), 'utf8'));
if (
  saved.entries.length !== 1 ||
  saved.entries[0].scenario.name !== 'Second reusable scenario' ||
  JSON.stringify(saved).includes('http')
)
  throw Error('Persistence mismatch');
fs.writeFileSync(
  join(out, 'scenario-library-results.json'),
  JSON.stringify({
    twoDistinctDefinitions: true,
    selectedLoad: true,
    deletePreservesEditor: true,
    noTraffic: true,
    dataOnlyPersistence: true,
  }),
);
await b.close();
