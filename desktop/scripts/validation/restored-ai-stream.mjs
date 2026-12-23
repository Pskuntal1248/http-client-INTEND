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
await p.getByLabel('Protocol', { exact: true }).click();
await p.getByRole('option', { name: 'AI', exact: true }).click();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/v1');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('AI request model').fill('fixture-workbench');
await p.getByLabel('AI request system prompt').fill('Fixture system');
await p.getByLabel('AI request user prompt').fill('Fixture user');
await p.getByLabel('AI request output cap').fill('700');
await p.getByLabel('Stream AI request').check();
await p.keyboard.press('Control+s');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
const payload = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (
  !payload.stream ||
  payload.max_tokens !== 700 ||
  payload.tools ||
  payload.messages[1].content !== 'Fixture user'
)
  throw Error('Workbench payload mismatch');
await p.getByLabel('Approve exact model payload').check();
await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
await p.locator('.response-view').filter({ hasText: 'STREAMING PREVIEW' }).waitFor();
await p.screenshot({ path: join(out, 'ai-stream-preview.png') });
await p.locator('.response-view').filter({ hasText: 'Fixture streaming 雪' }).waitFor();
await p.getByText('Completed compatible AI stream. No tools executed.', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Close assistant', exact: true }).click();
await p.screenshot({ path: join(out, 'ai-stream-result.png') });
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
await p.getByLabel('Approve exact model payload').check();
await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
await p.locator('.response-view').filter({ hasText: 'STREAMING PREVIEW' }).waitFor();
await p.getByRole('button', { name: 'Stop investigation', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).waitFor();
if (
  await p.getByText('Completed compatible AI stream. No tools executed.', { exact: true }).count()
)
  throw Error('Cancelled stream retained completed result');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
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
