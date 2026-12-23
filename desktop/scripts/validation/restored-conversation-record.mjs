import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
await p.getByText('Model connection', { exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model', { exact: true }).fill('fixture-only');
await p.getByLabel('Ask assistant').fill('Inspect the fixture request');
await p.locator('.agent-composer .consent input').check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
let payload = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (!payload.messages || payload.messages.some((m) => m.role === 'tool'))
  throw Error('Unexpected first payload');
await p.screenshot({ path: join(out, 'model-first-review.png') });
await p.getByLabel('Approve exact model payload').check();
await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
await p.waitForFunction(() => {
  const t = document.querySelector('[aria-label="Exact model payload"]');
  return t && JSON.parse(t.value).messages.some((m) => m.role === 'tool');
});
await p.screenshot({ path: join(out, 'model-tool-review.png') });
await p.getByRole('button', { name: 'Decline model turn', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).waitFor();
if (await p.getByRole('button', { name: 'Review proposed patch', exact: true }).count())
  throw Error('Declined turn exposed patch');
await p.locator('.agent-composer .consent input').check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
for (let i = 0; i < 2; i++) {
  await p.getByLabel('Exact model payload', { exact: true }).waitFor();
  await p.getByLabel('Approve exact model payload').check();
  await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
  if (i === 0)
    await p.waitForFunction(() => {
      const t = document.querySelector('[aria-label="Exact model payload"]');
      return t && JSON.parse(t.value).messages.some((m) => m.role === 'tool');
    });
}
await p.getByRole('button', { name: 'Review proposed patch', exact: true }).waitFor();
if (!(await p.locator('.agent-answer').innerText()).includes('No real model'))
  throw Error('Fixture final missing');
await p.getByText('Local conversation records', { exact: true }).click();
await p.getByRole('button', { name: 'Prepare conversation record', exact: true }).click();
const record = JSON.parse(await p.getByLabel('Conversation record review').inputValue());
record.title = 'Fixture saved record';
record.prompt = 'reviewed prompt only';
await p.getByLabel('Conversation record review').fill(JSON.stringify(record, null, 2));
await p
  .getByRole('button', { name: 'Save reviewed conversation record locally', exact: true })
  .click();
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
await p.getByText('Local conversation records', { exact: true }).click();
await p.getByRole('button', { name: 'Load record list', exact: true }).click();
await p.getByRole('button', { name: 'Fixture saved record', exact: true }).click();
await p.getByText('Fixture saved record · Read-only', { exact: true }).waitFor();
if (!(await p.locator('.conversation-records pre').innerText()).includes('reviewed prompt only'))
  throw Error('Record reload lost');
await p.locator('.conversation-records').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'conversation-record.png') });
fs.writeFileSync(
  join(out, 'record-results.json'),
  JSON.stringify({ explicitSave: true, reviewedPrompt: true, reloadReadOnly: true }),
);
await b.close();
