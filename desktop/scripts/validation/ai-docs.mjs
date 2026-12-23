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
let starts = 0,
  saves = 0,
  asks = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command')) {
    const c = r.postDataJSON().command;
    if (c === 'start_request') starts++;
    if (c === 'save_workspace') saves++;
    if (c === 'ask_agent') asks++;
  }
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const original = await p.getByLabel('Request URL').inputValue();
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
await p.getByText('Model connection', { exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model', { exact: true }).fill('fixture-ai-docs');
await p.getByLabel('Assistant task', { exact: true }).click();
await p
  .getByRole('option', { name: 'Draft reviewed request documentation', exact: true })
  .click({ force: true });
if (asks) throw Error('selectioninference');
await p.getByLabel('Ask assistant').fill('Suggest checks without assuming unobserved values');
const investigate = async () => {
  await p.locator('.agent-composer .consent input').check();
  await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
  for (let i = 0; i < 2; i++) {
    await p
      .getByLabel('Exact model payload', { exact: true })
      .waitFor({ timeout: 5000 })
      .catch(async (e) => {
        console.log(await p.locator('body').innerText());
        throw e;
      });
    await p.getByLabel('Approve exact model payload').check();
    await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
    await p.getByLabel('Exact model payload', { exact: true }).waitFor({ state: 'hidden' });
  }
};
await investigate();
await p.getByRole('button', { name: 'Review proposed patch', exact: true }).click();
const draft = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (Object.keys(draft).join(',') !== 'notes' || !draft.notes.includes('unknown'))
  throw Error('notesbad');
await p.screenshot({ path: join(out, 'ai-docs-review.png') });
await p.getByRole('button', { name: 'Apply reviewed patch to editor', exact: true }).click();
if ((await p.getByLabel('Request URL').inputValue()) !== original || starts || saves)
  throw Error('changedbehavior');
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByLabel('Request notes').scrollIntoViewIfNeeded();
if (!(await p.getByLabel('Request notes').inputValue()).includes('Fixture documentation only'))
  throw Error('notesnotapplied');
await p.screenshot({ path: join(out, 'ai-docs-applied.png') });
fs.writeFileSync(
  join(out, 'ai-docs-proof.json'),
  JSON.stringify(
    {
      notesOnly: true,
      unknownResponseLabelled: true,
      exactModelTurns: 2,
      reviewBeforeApply: true,
      apiCalls: starts,
      saves,
      originalUrlPreserved: true,
      externalProvider: false,
    },
    null,
    2,
  ),
);
await b.close();
