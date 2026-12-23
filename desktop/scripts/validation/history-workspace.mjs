import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 940 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'start_request') sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.getByRole('heading', { name: 'No executions yet', exact: true }).waitFor();
await p.getByRole('button', { name: 'Collections', exact: true }).click();
await p.locator('.collection-tree .tree-request').first().click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.getByRole('button', { name: 'History', exact: true }).click();
const filterHistory = p.getByRole('textbox', { name: 'Filter history' });
await filterHistory.fill('no execution matches this');
await p.getByText('No executions match this filter.', { exact: true }).waitFor();
await filterHistory.clear();
await p.locator('.history-item').click();
await p.getByRole('heading', { name: 'Retained response', exact: true }).waitFor();
if (
  !(await p.locator('.history-response-body').innerText()).includes('INTEND Workspace') ||
  sends !== 1
)
  throw Error('History retrieval incorrect');
const formatted = await p.locator('.history-response-body').innerText();
if (
  !formatted.includes('\n') ||
  (await p.locator('.history-item[aria-pressed=true]').count()) !== 1
)
  throw Error('Readable JSON/selected run missing');
await p.getByLabel('Historical response display').selectOption('raw');
const raw = await p.locator('.history-response-body').innerText();
if (JSON.stringify(JSON.parse(raw)) !== JSON.stringify(JSON.parse(formatted)))
  throw Error('Formatting changed data');
await p.getByLabel('Historical response display').selectOption('pretty');
await p.screenshot({ path: join(out, 'history-workspace-dark.png') });
const compare = p.getByRole('button', { name: 'Compare retained responses', exact: true });
if (!(await compare.isDisabled())) throw Error('Comparison should require two completed runs');
await p.getByRole('button', { name: 'Open current request', exact: true }).click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.locator('.history-item').first().click();
await p.getByRole('heading', { name: 'Retained response', exact: true }).waitFor();
await compare.click();
await p.getByRole('dialog', { name: 'Compare retained responses', exact: true }).waitFor();
await p.getByRole('button', { name: 'Close comparison', exact: true }).click();
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.setViewportSize({ width: 1100, height: 820 });
await p.waitForTimeout(400);
const contrast = await p.evaluate(() => ({
  rail: getComputedStyle(document.querySelector('.rail .selected')).backgroundColor,
  tab: getComputedStyle(document.querySelector('.request-tab.active')).backgroundColor,
}));
if (contrast.rail !== 'rgb(236, 236, 239)' || contrast.tab !== 'rgb(233, 233, 236)')
  throw Error('Light selected backgrounds wrong ' + JSON.stringify(contrast));
await p.screenshot({ path: join(out, 'history-workspace-narrow-light.png') });
await p.getByRole('button', { name: 'Open current request', exact: true }).click();
await p.getByLabel('Request URL', { exact: true }).waitFor();
if (sends !== 2) throw Error('Open current resent');
await p.reload();
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.getByRole('heading', { name: 'No executions yet', exact: true }).waitFor();
if (errors.length) throw Error(errors.join(';'));
console.log('PASS history workspace retention/no send/compare/return/reload');
await b.close();
