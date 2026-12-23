import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const runs = [];
p.on('response', async (r) => {
  try {
    if (r.url().endsWith('/command')) {
      const q = r.request().postDataJSON();
      if (q.command === 'ai_workbench_send') runs.push(await r.json());
    }
  } catch {}
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Protocol', { exact: true }).click();
await p.getByRole('option', { name: 'AI', exact: true }).click();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/v1');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('AI request model').fill('fixture-workbench');
await p.getByLabel('AI request user prompt').fill('Return a JSON object with fixture true.');
await p.getByLabel('AI output format').selectOption('json_object');
await p.keyboard.press('Control+s');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
const payload = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (
  payload.response_format.type !== 'json_object' ||
  payload.messages.at(-1).content !== 'Return a JSON object with fixture true.'
)
  throw Error('Formatpayloadbad');
await p.screenshot({ path: join(out, 'ai-format-review.png') });
await p.getByRole('button', { name: 'Decline model turn', exact: true }).click();
if (fs.existsSync(join(out, 'ai-request-wire.json'))) throw Error('Declinesent');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
await p.getByLabel('Approve exact model payload').check();
await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
await p.waitForTimeout(1000);
await p.getByRole('button', { name: 'Close assistant', exact: true }).click();
await p.screenshot({ path: join(out, 'ai-format-result.png') });
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
if ((await p.getByLabel('AI output format').inputValue()) !== 'json_object')
  throw Error('Formatnotpersisted');
await p.getByLabel('AI request model').fill('fixture-invalid-json');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
await p.getByLabel('Approve exact model payload').check();
await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
await p.waitForTimeout(1000);
console.log(JSON.stringify(runs));
if (
  !JSON.stringify(runs[0]).includes('valid-json-object') ||
  !JSON.stringify(runs[1]).includes('invalid-json-or-bound-exceeded')
)
  throw Error('Localcheckbad');
await p.getByRole('button', { name: 'Close assistant', exact: true }).click();
await p.locator('#response-tab-Tests').click();
await p.screenshot({ path: join(out, 'ai-format-invalid.png') });
await b.close();
