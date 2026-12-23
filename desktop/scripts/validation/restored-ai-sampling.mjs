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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Protocol', { exact: true }).click();
await p.getByRole('option', { name: 'AI', exact: true }).click();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/v1');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('AI request model').fill('fixture-workbench');
await p.getByLabel('AI request system prompt').fill('Fixture system');
await p.getByLabel('AI request user prompt').fill('Fixture user');
await p.getByLabel('AI request output cap').fill('700');
await p.getByLabel('AI sampling override').selectOption('temperature');
await p.getByLabel('AI sampling value').fill('0.2');
await p.keyboard.press('Control+s');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
const payload = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (
  payload.max_tokens !== 700 ||
  payload.temperature !== 0.2 ||
  Object.hasOwn(payload, 'top_p') ||
  payload.tools ||
  payload.messages[1].content !== 'Fixture user'
)
  throw Error('Workbench payload mismatch');
await p.screenshot({ path: join(out, 'ai-sampling-review.png') });
await p.getByLabel('Approve exact model payload').check();
await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
await p.locator('.response-view').filter({ hasText: 'No real model' }).waitFor();
const wire = JSON.parse(fs.readFileSync(join(out, 'ai-request-wire.json'), 'utf8'));
if (wire.temperature !== 0.2 || Object.hasOwn(wire, 'top_p')) throw Error('Samplingwirewrong');
await p.getByRole('button', { name: 'Close assistant', exact: true }).click();
await p.screenshot({ path: join(out, 'ai-sampling-result.png') });
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
if (
  (await p.getByLabel('AI sampling override').inputValue()) !== 'temperature' ||
  (await p.getByLabel('AI sampling value').inputValue()) !== '0.2'
)
  throw Error('Samplingnotpersisted');
await p.getByLabel('AI sampling override').selectOption('default');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
const omitted = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (Object.hasOwn(omitted, 'temperature') || Object.hasOwn(omitted, 'top_p'))
  throw Error('Defaultsnotomitted');
await p.getByRole('button', { name: 'Decline model turn', exact: true }).click();
if (
  (await p.getByLabel('AI request model').inputValue()) !== 'fixture-workbench' ||
  (await p.getByLabel('AI request output cap').inputValue()) !== '700'
)
  throw Error('AI save/reload mismatch');
fs.writeFileSync(
  join(out, 'ai-workbench-results.json'),
  JSON.stringify({
    exactReviewedPayload: true,
    noTools: true,
    actualFixtureResponse: true,
    settingsReload: true,
  }),
);
await b.close();
