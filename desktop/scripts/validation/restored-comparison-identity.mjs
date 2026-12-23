import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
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
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/comparison-json');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('OLD_PRIVATE'),
);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('NEW_PRIVATE'),
);
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.getByText('Compare retained responses', { exact: true }).click();
const options = await p
  .getByLabel('Before response run')
  .locator('option')
  .evaluateAll((es) => es.map((e) => e.value).filter(Boolean));
if (options.length !== 2) throw Error('Missinghistory');
await p.getByLabel('Before response run').selectOption(options[1]);
await p.getByLabel('After response run').selectOption(options[0]);
await p.getByRole('button', { name: 'Pin selected before run', exact: true }).click();
await p.getByRole('button', { name: 'Compare exact runs offline', exact: true }).click();
await p.getByLabel('Retained response comparison').waitFor();
const r = JSON.parse(await p.getByLabel('Retained response comparison').inputValue());
if (!r.sameExecutionConfiguration || !r.sameResolvedDestination) throw Error('Identity missing');
if (
  !r.changes.some((c) => c.change === 'type_changed') ||
  !r.valueChanges ||
  JSON.stringify(r).includes('OLD_PRIVATE') ||
  JSON.stringify(r).includes('NEW_PRIVATE') ||
  sends !== 2
)
  throw Error('badcomparison');
await p.screenshot({ path: join(out, 'comparison-pinned-identity.png') });
await p
  .getByRole('button', { name: 'Prepare comparison for Assistant review', exact: true })
  .click();
await p.getByText('Context & model', { exact: true }).click();
await p.getByLabel('Include comparison in Assistant context').waitFor();
if (await p.getByLabel('Include comparison in Assistant context').isChecked())
  throw Error('autoenabled');
await p.getByLabel('Include comparison in Assistant context').check();
await p.getByText('Model connection', { exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model', { exact: true }).fill('fixture-ai-comparison');
await p.getByLabel('Assistant task', { exact: true }).click();
await p
  .getByRole('option', { name: 'Analyze observed response changes', exact: true })
  .click({ force: true });
await p.getByLabel('Ask assistant').fill('Explain observed changes only,not schema compatibility');
await p.locator('.agent-composer .consent input').check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
await p.getByLabel('Approve exact model payload').check();
await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor({ state: 'hidden' });
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
const held = await p.getByLabel('Exact model payload', { exact: true }).inputValue();
if (!held.includes('type_changed') || held.includes('OLD_PRIVATE') || held.includes('NEW_PRIVATE'))
  throw Error('disclosurebad');
await p.getByLabel('Exact model payload', { exact: true }).evaluate((e) => {
  const i = e.value.indexOf('type_changed');
  e.scrollTop = Math.max(0, (e.value.slice(0, i).split('\n').length - 7) * 17);
});
await p.screenshot({ path: join(out, 'ai-comparison-disclosure.png') });
await p.getByLabel('Approve exact model payload').check();
await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
await p.locator('.agent-answer').waitFor();
if (
  !(await p.locator('.agent-answer').innerText()).includes('Observed changes only') ||
  sends !== 2
)
  throw Error('answerbad');
await p.locator('.agent-answer').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'ai-comparison-answer.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed');
await p.locator('.agent-composer .consent input').check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
if (await p.getByLabel('Exact model payload', { exact: true }).count()) throw Error('stalecontext');
fs.writeFileSync(
  join(out, 'ai-comparison-proof.json'),
  JSON.stringify(
    {
      explicitApiSends: sends,
      exactRetainedIds: true,
      defaultOff: true,
      valuesOmitted: true,
      typeChange: true,
      valueChangeCount: true,
      modelResultHeldForReview: true,
      approvedAnswer: true,
      staleContextRefused: true,
      externalModels: false,
    },
    null,
    2,
  ),
);
await b.close();
