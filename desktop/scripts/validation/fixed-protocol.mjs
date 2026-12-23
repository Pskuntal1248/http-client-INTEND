import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 940 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
if ((await p.getByLabel('Protocol', { exact: true }).evaluate((e) => e.tagName)) !== 'SPAN')
  throw Error('Protocol mutable');
await p.getByLabel('HTTP method', { exact: true }).click();
await p.getByRole('option', { name: 'PATCH', exact: true }).click();
if (!(await p.getByLabel('HTTP method', { exact: true }).innerText()).includes('PATCH'))
  throw Error('HTTP method not editable');
await p.locator('.collection-heading').first().click({ button: 'right' });
await p.getByRole('menuitem', { name: 'New request...', exact: true }).click();
await p.getByRole('dialog', { name: 'Create request', exact: true }).waitFor();
await p.getByRole('button', { name: 'Server-sent events Receive a live event stream' }).click();
await p.getByRole('button', { name: 'Create request', exact: true }).click();
if ((await p.getByLabel('Protocol', { exact: true }).innerText()) !== 'SSE')
  throw Error('SSE creation');
if (await p.getByLabel('HTTP method', { exact: true }).count()) throw Error('SSE method selector');
await p.screenshot({ path: join(out, 'fixed-sse.png') });
await p.getByRole('button', { name: 'New request in Project API', exact: true }).click();
await p.getByRole('dialog', { name: 'Create request', exact: true }).waitFor();
await p.screenshot({ path: join(out, 'collection-new.png') });
console.log('PASS fixed request protocols', out);
await b.close();
