import { chromium } from 'playwright-core';
const b = await chromium.launch({ headless: true });
const p = await b.newPage();
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
await p.getByLabel('Filter request protocol').click();
await p.getByRole('option', { name: 'GraphQL', exact: true }).click();
if ((await p.locator('.tree-request').count()) !== 1) throw Error('Protocol filter failed');
await p.getByLabel('Filter request protocol').click();
await p.getByRole('option', { name: 'All protocols', exact: true }).click();
if ((await p.locator('.tree-request').count()) !== 5) throw Error('Reset filter failed');
const sep = p.getByRole('separator', { name: 'Resize collection explorer' });
await sep.focus();
await sep.press('ArrowRight');
if ((await sep.getAttribute('aria-valuenow')) !== '234')
  throw Error('Explorer keyboard resize failed');
await p.getByTitle('Toggle Project API').click();
if ((await p.locator('.tree-request').count()) !== 2) throw Error('Collapse collection failed');
await p.getByTitle('Toggle Project API').click();
await p.getByTitle('Collapse sidebar').click();
if (!(await p.getByRole('button', { name: 'Collections', exact: true }).isVisible()))
  throw Error('Icon rail missing');
if (!(await p.getByLabel('Filter request protocol').isVisible()))
  throw Error('Tools collapsed with nav');
await b.close();
