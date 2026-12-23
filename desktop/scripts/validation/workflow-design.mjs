import { chromium } from 'playwright-core';
import { join } from 'node:path';
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 1050 } });
let sends = 0,
  errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.route('http://127.0.0.1:4319/command', async (r) => {
  if (['start_request', 'ask_agent'].includes(r.request().postDataJSON().command)) sends++;
  return r.continue();
});
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
const original = await p.getByLabel('Request URL').inputValue();
await p.getByRole('button', { name: 'Preview request + response designs' }).click();
const d = p.getByRole('dialog');
await d.getByRole('button', { name: 'BASE_URL' }).click();
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'request-body-design.png'),
  fullPage: true,
});
await d.getByRole('button', { name: 'Add example field' }).click();
if ((await d.locator('.form-line').count()) !== 4) throw Error('Fixture add row failed');
await d.getByRole('button', { name: 'Remove example row 4' }).click();
await d.getByRole('button', { name: 'Raw JSON', exact: true }).click();
if (!(await d.locator('.workflow-json').isVisible())) throw Error('Raw mode missing');
await d.getByRole('button', { name: 'URL encoded', exact: true }).click();
if ((await d.locator('.encoded-line').count()) !== 2) throw Error('Encoded mode missing');
await d.getByRole('button', { name: 'Response inspection', exact: true }).click();
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'response-tree-design.png'),
  fullPage: true,
});
await d.locator('.json-tree>button').click();
if (await d.locator('.tree-object').count()) throw Error('Tree collapse failed');
await d.locator('.json-tree>button').click();
await d.getByRole('button', { name: 'Compare runs', exact: true }).click();
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'response-compare-design.png'),
  fullPage: true,
});
await p.getByTitle('Close workflow preview').click();
if (original !== (await p.getByLabel('Request URL').inputValue()))
  throw Error('Prototype changed request');
if (sends || errors.length) throw Error('Prototype side effect or crash: ' + errors);
await b.close();
