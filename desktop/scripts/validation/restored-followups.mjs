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
await p.getByLabel('Include reviewed session followups').check();
await p.getByLabel('Ask assistant').fill('Followup fixture question');
await p.locator('.agent-composer .consent input').check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
payload = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (
  !payload.messages.some((m) => m.role === 'assistant' && m.content.includes('No real model')) ||
  !payload.messages.some((m) => m.role === 'user' && m.content === 'Followup fixture question')
)
  throw Error('Session history omitted');
await p.screenshot({ path: join(out, 'session-followup-review.png') });
await p.getByRole('button', { name: 'Decline model turn', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).waitFor();
await p.getByRole('button', { name: 'New conversation', exact: true }).click();
if (await p.getByLabel('Ask assistant').inputValue())
  throw Error('New conversation composer retained');
if (await p.getByText('Current session conversation', { exact: true }).count())
  throw Error('New conversation history retained');
fs.writeFileSync(
  join(out, 'followup-results.json'),
  JSON.stringify({ explicitOptin: true, historyInExactReview: true, newConversationClears: true }),
);
await b.close();
