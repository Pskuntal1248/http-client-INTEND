import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.waitForFunction(() => document.querySelectorAll('.history-item').length === 1);
let waiting = false,
  release;
const gate = new Promise((r) => (release = r));
await p.route('http://127.0.0.1:4319/command', async (route) => {
  const body = route.request().postDataJSON();
  if (body.command === 'poll_run' && !waiting) {
    waiting = true;
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  } else await route.continue();
});
await p.locator('.history-item').click();
while (!waiting) await p.waitForTimeout(10);
await p.getByRole('button', { name: 'Collections', exact: true }).click();
await p.getByLabel('Request URL').fill('{{BASE_URL}}/image-base64');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
release();
await p.waitForTimeout(300);
if ((await p.locator('.statusbar').innerText()).includes('Historical response opened'))
  throw Error('Delayed history replaced a newer run');
if (!(await p.locator('.response-view').innerText()).includes('iVBORw0KGgo'))
  throw Error('Newer response pixels/data lost');
await p.unroute('http://127.0.0.1:4319/command');
waiting = false;
let releaseEdit;
const editGate = new Promise((r) => (releaseEdit = r));
await p.route('http://127.0.0.1:4319/command', async (route) => {
  const body = route.request().postDataJSON();
  if (body.command === 'poll_run' && !waiting) {
    waiting = true;
    const response = await route.fetch();
    await editGate;
    await route.fulfill({ response });
  } else await route.continue();
});
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.locator('.history-item').last().click();
while (!waiting) await p.waitForTimeout(10);
await p.getByRole('button', { name: 'Collections', exact: true }).click();
await p.getByLabel('Request URL').fill('{{BASE_URL}}/edited-without-send');
releaseEdit();
await p.waitForTimeout(300);
if ((await p.locator('.statusbar').innerText()).includes('Historical response opened'))
  throw Error('Delayed history survived editor change');
if (!(await p.locator('.response-view').innerText()).includes('No response yet'))
  throw Error('Editor change restored an old response');
await p.unroute('http://127.0.0.1:4319/command');
waiting = false;
let releaseSelect;
const selectGate = new Promise((r) => (releaseSelect = r));
await p.route('http://127.0.0.1:4319/command', async (route) => {
  const body = route.request().postDataJSON();
  if (body.command === 'poll_run' && !waiting) {
    waiting = true;
    const response = await route.fetch();
    await selectGate;
    await route.fulfill({ response });
  } else await route.continue();
});
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.locator('.history-item').last().click();
while (!waiting) await p.waitForTimeout(10);
await p.getByRole('button', { name: 'Collections', exact: true }).click();
await p.locator('.tree-request').filter({ hasText: 'Explore GraphQL' }).click();
releaseSelect();
await p.waitForTimeout(300);
if ((await p.getByLabel('Request URL').inputValue()) !== '{{BASE_URL}}/graphql')
  throw Error('Late history changed selected request');
fs.writeFileSync(
  join(output, 'history-race-results.json'),
  JSON.stringify({
    delayedHistory: true,
    newerRunPreserved: true,
    newerBodyPreserved: true,
    editorChangePreserved: true,
    requestSelectionPreserved: true,
  }),
);
await b.close();
