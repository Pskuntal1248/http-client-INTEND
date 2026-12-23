import { chromium } from 'playwright-core';
const b = await chromium.launch({ headless: true });
const p = await b.newPage();
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let release;
const wait = new Promise((r) => (release = r));
await p.route('http://127.0.0.1:4319/command', async (r) => {
  const d = r.request().postDataJSON();
  if (d.command === 'ask_agent') {
    await wait;
    return r.fulfill({
      json: {
        requestId: 'list',
        answer: 'Fixture delayed answer',
        steps: [],
        proposal: null,
        provider: 'local',
        model: 'fixture',
        modelCalls: 1,
      },
    });
  }
  return r.continue();
});
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(700);
await p.getByRole('tab', { name: 'Assistant', exact: true }).click();
await p.getByLabel('Ask assistant', { exact: true }).fill('Explain the current request');
const consent = p.locator('.consent input');
for (const label of ['Include redacted JSON request body', 'Include redacted JSON response']) {
  await consent.check();
  await p.getByLabel(label, { exact: true }).check();
  if (await consent.isChecked()) throw Error('Review survived changed inclusion ' + label);
}
await consent.check();
await p.locator('.agent-composer textarea').fill('New user prompt');
if (await consent.isChecked()) throw Error('Review survived prompt change');
await p.getByLabel('AI model', { exact: true }).fill('fixture');
await consent.check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
await p.waitForTimeout(100);
for (const label of ['AI provider', 'AI provider URL', 'AI model', 'AI provider key'])
  if (!(await p.getByLabel(label, { exact: true }).isDisabled()))
    throw Error('Mutable during inference: ' + label);
if (await consent.isChecked()) throw Error('Consumed review not cleared');
release();
await p.waitForTimeout(100);
await b.close();
