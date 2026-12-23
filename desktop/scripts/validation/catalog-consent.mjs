import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let allow = false,
  calls = 0,
  confirmed = '';
p.on('dialog', (d) => {
  confirmed = d.message();
  return allow ? d.accept() : d.dismiss();
});
await p.route('http://127.0.0.1:4319/command', async (r) => {
  const d = r.request().postDataJSON();
  if (d.command === 'list_ai_models') {
    calls++;
    if (d.args.allowRemote !== true) throw Error('missing remote disclosure grant');
    return r.fulfill({
      json: { models: ['fixture-model'], message: 'Fixture catalog only', hasMore: false },
    });
  }
  return r.continue();
});
await p.goto('http://127.0.0.1:1420');
await p.getByRole('tab', { name: 'Assistant', exact: true }).click();
await p.getByLabel('AI provider', { exact: true }).click();
await p.getByRole('option', { name: 'Local / custom compatible', exact: true }).click();
await p.getByLabel('AI provider URL').fill('https://catalog.example.invalid/v1');
await p.getByLabel('AI provider key').fill('fixture-key-not-real');
await p.getByRole('button', { name: 'Load models', exact: true }).click();
await p.waitForTimeout(150);
if (calls || !confirmed.includes('catalog.example.invalid'))
  throw Error('decline sent key or failed host disclosure');
allow = true;
await p.getByRole('button', { name: 'Load models', exact: true }).click();
await p.getByLabel('Available AI models').waitFor();
if (calls !== 1) throw Error('approved catalog not called once');
fs.writeFileSync(
  join(output, 'catalog-consent-results.json'),
  JSON.stringify({
    customHostDisclosed: true,
    declineNoCall: true,
    backendAllowRemote: true,
    fixtureOnly: true,
  }),
);
await b.close();
