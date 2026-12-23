import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'workflow_start') sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL', { exact: true }).fill('http://127.0.0.1:4320/projects');
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByRole('button', { name: 'Visual workflows', exact: true }).click();
await p.getByRole('heading', { name: 'Visual workflows', exact: true }).waitFor();
if ((await p.locator('.graph-scenario').evaluate((e) => getComputedStyle(e).position)) === 'fixed')
  throw Error('Canvas overlay remains');
await p.getByRole('button', { name: 'Add visual node', exact: true }).click();
const canvas = await p.locator('.scenario-canvas-scroll').boundingBox(),
  detail = await p.locator('.workflow-detail-backdrop').boundingBox();
if (detail.x < canvas.x + canvas.width - 2 || Math.abs(detail.y - canvas.y) > 3)
  throw Error('Step details not adjacent');
await p.getByRole('button', { name: 'Fit canvas', exact: true }).click();
await p.locator('.runner-workspace').evaluate((e) => (e.scrollTop = 0));
await p.screenshot({ path: join(out, 'workflow-workspace-dark.png') });
await p.getByRole('button', { name: 'Collection run', exact: true }).click();
await p.getByRole('button', { name: 'Run collection', exact: true }).waitFor();
await p.getByRole('button', { name: 'Visual workflows', exact: true }).click();
if ((await p.getByLabel('Inspect node node1', { exact: true }).count()) !== 1)
  throw Error('View switch lost draft');
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
await p.getByLabel('Connect success first', { exact: true }).click();
await p.getByLabel('Inspect node node1', { exact: true }).click();
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
await p.getByRole('dialog', { name: 'Review graph execution', exact: true }).waitFor();
await p.getByRole('button', { name: 'Cancel graph review', exact: true }).click();
if (sends) throw Error('Editing/review cancel sent');
await p.setViewportSize({ width: 1100, height: 820 });
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.getByLabel('Inspect node node1', { exact: true }).click();
await p.getByRole('button', { name: 'Fit canvas', exact: true }).click();
await p.locator('.runner-workspace').evaluate((e) => (e.scrollTop = 0));
const bounds = await p.locator('.scenario-canvas-scroll').boundingBox(),
  node = await p.getByLabel('Inspect node node1', { exact: true }).boundingBox();
if (node.x + node.width > bounds.x + bounds.width + 1) throw Error('Fit leaves node clipped');
await p.screenshot({ path: join(out, 'workflow-workspace-narrow-light.png') });
await p.locator('.runner-workspace').evaluate((e) => (e.scrollTop = 300));
for (const name of ['Visual workflows', 'Review graph execution', 'Stop graph execution']) {
  const x = await p.getByRole('button', { name, exact: true }).boundingBox();
  if (x.y < 80 || x.y > 650) throw Error('Primary action not sticky ' + name);
}
await p.screenshot({ path: join(out, 'workflow-workspace-scrolled-actions.png') });
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
await p.getByRole('button', { name: 'Fit canvas', exact: true }).click();
await p.getByLabel('Workflow zoom', { exact: true }).selectOption('1');
await p.locator('.scenario-canvas-scroll').evaluate((e) => (e.scrollLeft = 250));
if ((await p.locator('.scenario-canvas-scroll').evaluate((e) => e.scrollLeft)) < 200)
  throw Error('Pan unavailable');
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Appearance', exact: true })
  .click();
await p.getByText('Advanced appearance JSON', { exact: true }).click();
await p.getByLabel('Appearance JSON').fill('null');
await p.getByRole('button', { name: 'Apply appearance', exact: true }).click();
await p.getByText('Error: Appearance must be object', { exact: true }).waitFor();
if (errors.length) throw Error(errors.join(';'));
console.log('PASS workspace geometry/draft retention/review cancel/invalid appearance', out);
await b.close();
