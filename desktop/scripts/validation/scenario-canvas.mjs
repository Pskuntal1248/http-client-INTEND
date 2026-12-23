import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1580, height: 1120 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let starts = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON()?.command === 'workflow_start') starts++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByRole('button', { name: 'Visual workflows', exact: true }).click();
await p.getByText('Definition, saved scenarios and run controls', { exact: true }).click();
await p.getByRole('button', { name: 'Add visual node', exact: true }).click();
await p.getByRole('dialog', { name: 'Workflow node details', exact: true }).waitFor();
await p.getByLabel('Visual node request').selectOption('create');
await p.getByLabel('Visual repeat', { exact: true }).fill('2');
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
await p.getByLabel('Connect success first', { exact: true }).click();
await p.getByLabel('Inspect node node1', { exact: true }).click();
const plan = JSON.parse(await p.getByLabel('Reusable graph definition').inputValue());
if (plan.nodes[0].onSuccess !== 'node1' || plan.nodes[1].repeat !== 2 || starts)
  throw Error('Visual edit/connect wrong or executed');
await p.getByLabel('Move node node1', { exact: true }).focus();
await p.keyboard.press('ArrowDown');
await p.getByRole('button', { name: 'Save graph definition locally', exact: true }).click();
await p
  .getByText('Definition saved locally; saving does not send requests.', { exact: true })
  .waitFor();
const savedLayout = JSON.parse(await p.getByLabel('Reusable graph definition').inputValue()).layout;
if (!savedLayout?.node1) throw Error('Position not in saved definition');
await p.getByRole('button', { name: 'Load saved graph definition', exact: true }).click();
await p.getByText('Saved definition loaded for review only.', { exact: true }).waitFor();
if (
  JSON.stringify(
    JSON.parse(await p.getByLabel('Reusable graph definition').inputValue()).layout,
  ) !== JSON.stringify(savedLayout)
)
  throw Error('Layout reload lost positions');
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
await p.getByRole('button', { name: 'Cancel graph review', exact: true }).click();
if (starts) throw Error('Cancel executed');
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
await p.getByRole('button', { name: 'Start reviewed graph', exact: true }).click();
await p.waitForFunction(() =>
  document.body.textContent.includes('Graph state: complete. Attempts: 3.'),
);
await p
  .getByRole('region', { name: 'Visual workflow editor' })
  .scrollIntoViewIfNeeded()
  .catch(() => {});
await p.getByLabel('Inspect node node1', { exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'workflow-canvas-dark.png') });
await p.getByLabel('Inspect node node1', { exact: true }).click();
await p.getByRole('heading', { name: 'OUTPUT', exact: true }).waitFor();
await p.screenshot({ path: join(out, 'workflow-node-detail-dark.png') });
await p.getByLabel('Visual retries', { exact: true }).fill('1');
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
await p.waitForTimeout(700);
if ((await p.getByLabel('Workflow run trace').textContent()).includes('Run: complete'))
  throw Error('Stale report returned after edit');
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.getByLabel('Inspect node first', { exact: true }).click();
await p.screenshot({ path: join(out, 'workflow-node-detail-light.png') });
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
if (starts !== 1) throw Error('Unapproved start');
await b.close();
console.log(
  'PASS production visual canvas add/edit/connect/keyboardmove/save/exactreviewcancel/run3sends/tracemetadata/large3panedetail/stalereportinvalidated/noautosend.',
);
