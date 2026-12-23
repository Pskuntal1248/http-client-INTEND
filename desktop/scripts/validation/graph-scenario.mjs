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
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('workflow_start')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByRole('button', { name: 'Visual workflows', exact: true }).click();
await p.getByText('Definition, saved scenarios and run controls', { exact: true }).click();
const n = (id, requestId, onSuccess = '', onFailure = '') => ({
  id,
  requestId,
  repeat: 1,
  retries: 0,
  delayMs: 0,
  onSuccess,
  onFailure,
  condition: { kind: 'always' },
});
const plan = {
  version: 1,
  name: 'Fixture branching graph',
  entry: 'first',
  maxSteps: 4,
  nodes: [
    n('first', 'list', 'second'),
    { ...n('second', 'create'), repeat: 2, condition: { kind: 'previous-status', status: 200 } },
  ],
};
await p.getByLabel('Reusable graph definition').fill(JSON.stringify(plan, null, 2));
await p.getByRole('button', { name: 'Save graph definition locally', exact: true }).click();
await p
  .getByText('Definition saved locally; saving does not send requests.', { exact: true })
  .waitFor();
const saved = fs.readFileSync(join(out, 'data/workflow-scenario.json'), 'utf8');
if (saved.includes('http') || sends) throw Error('Save leaked/sent');
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
await p.getByRole('heading', { name: 'Review graph execution', exact: true }).waitFor();
const review = JSON.parse(await p.getByLabel('Exact graph execution review').inputValue());
if (
  review.maximumSends !== 4 ||
  review.nodeDestinations.length !== 2 ||
  !review.workspace.requests.some((r) => r.id === 'create') ||
  sends
)
  throw Error('Review incomplete/send');
await p.getByLabel('Graph execution send limit').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graph-review-dark.png') });
await p
  .getByLabel('Graph destination and payload review')
  .locator('article')
  .last()
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graph-payload-dark.png') });
await p.getByRole('button', { name: 'Cancel graph review', exact: true }).click();
if (sends) throw Error('Cancel sent');
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
await p.getByRole('button', { name: 'Start reviewed graph', exact: true }).click();
await p.waitForFunction(() =>
  document.body.textContent.includes('Graph state: complete. Attempts: 3.'),
);
const result = JSON.parse(await p.getByLabel('Graph execution report').textContent());
if (result.rows.length !== 3 || sends !== 1 || result.rows.some((r) => r.status !== 200))
  throw Error('Graph execution wrong');
await p.getByLabel('Graph execution report').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graph-result-dark.png') });
await p.reload();
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByRole('button', { name: 'Visual workflows', exact: true }).click();
await p.getByText('Definition, saved scenarios and run controls', { exact: true }).click();
await p.getByRole('button', { name: 'Load saved graph definition', exact: true }).click();
await p.getByText('Saved definition loaded for review only.', { exact: true }).waitFor();
if (
  JSON.parse(await p.getByLabel('Reusable graph definition').inputValue()).nodes.length !== 2 ||
  sends !== 1
)
  throw Error('Load wrong/autosend');
await p.emulateMedia({ colorScheme: 'light' });
await p.evaluate(() => {
  document.documentElement.dataset.theme = 'light';
  document.documentElement.classList.remove('dark');
  document.documentElement.style.colorScheme = 'light';
});
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
await p.getByRole('heading', { name: 'Review graph execution', exact: true }).waitFor();
await p.getByLabel('Graph execution send limit').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graph-review-light.png') });
await p.getByRole('button', { name: 'Cancel graph review', exact: true }).click();
await b.close();
console.log(
  'Graph scenario production fixture: private exact review,decline,save/load,three real local sends,conditions/repeats,metadata report passed.',
);
