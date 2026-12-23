import { chromium } from 'playwright-core';
const b = await chromium.launch({ headless: true });
const p = await b.newPage();
let asks = 0;
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.route('http://127.0.0.1:4319/command', async (r) => {
  const d = r.request().postDataJSON();
  if (d.command === 'ask_agent') {
    asks++;
    return r.fulfill({ json: {} });
  }
  if (d.command === 'list_ai_models')
    return r.fulfill({ json: { models: ['fixture-catalog'], message: 'fixture', hasMore: false } });
  return r.continue();
});
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(700);
await p.getByRole('button', { name: 'Assistant', exact: true }).click();
await p.getByLabel('Ask assistant', { exact: true }).fill('Explain the current request');
await p.locator('.consent input').check();
await p.getByRole('button', { name: 'Load models', exact: true }).click();
await p.waitForTimeout(200);
if (await p.locator('.consent input').isChecked()) throw Error('Catalog retained approval');
await p.getByLabel('Include redacted JSON response', { exact: true }).check();
await p.locator('.consent input').check();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(700);
await p.getByRole('button', { name: 'Assistant', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
if (asks) throw Error('New response bypassed reviewed fingerprint');
if (!(await p.locator('.statusbar').innerText()).includes('Context changed after review'))
  throw Error('Missing stale review notice');
await b.close();
