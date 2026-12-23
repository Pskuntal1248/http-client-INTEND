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
await p.getByLabel('AI model', { exact: true }).fill('fixture-ai-tests');
await p.getByLabel('Assistant task', { exact: true }).scrollIntoViewIfNeeded();
await p.waitForTimeout(250);
await p.getByLabel('Assistant task', { exact: true }).click();
await p.getByRole('option', { name: 'Generate reviewed assertions', exact: true }).click();
await p
  .getByLabel('Assistant task', { exact: true })
  .filter({ hasText: 'Generate reviewed assertions' })
  .waitFor();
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
if (!JSON.parse(await p.getByLabel('Review JSON').inputValue()).assertions)
  throw Error('testsabsent');
await p.screenshot({ path: join(out, 'ai-tests-before-after.png') });
await p.getByRole('button', { name: 'Apply reviewed patch to editor', exact: true }).click();
await p.locator('.request-options').getByRole('tab', { name: /Tests/ }).click();
if ((await p.locator('.assertion-row').count()) !== 2) throw Error('not2tests');
if (starts || saves) throw Error('autosend/save');
await p.getByLabel('AI model', { exact: true }).fill('fixture-ai-draft');
await p.getByLabel('Assistant task', { exact: true }).scrollIntoViewIfNeeded();
await p.waitForTimeout(250);
await p.getByLabel('Assistant task', { exact: true }).click();
await p.getByRole('option', { name: 'Generate a new HTTP request draft', exact: true }).click();
await p
  .getByLabel('Assistant task', { exact: true })
  .filter({ hasText: 'Generate a new HTTP request draft' })
  .waitFor();
await p
  .getByLabel('Ask assistant')
  .fill('Draft POST http://127.0.0.1:4320/projects with reviewed fixture name');
await investigate();
await p.getByRole('button', { name: 'Review new request draft', exact: true }).click();
await p.screenshot({ path: join(out, 'ai-new-request-review.png') });
const text = await p.getByLabel('Review JSON').inputValue();
await p
  .getByLabel('Review JSON')
  .fill(JSON.stringify({ ...JSON.parse(text), auth: { kind: 'bearer' } }));
await p.getByRole('button', { name: 'Add reviewed draft to editor', exact: true }).click();
await p.getByLabel('Review JSON').waitFor();
if ((await p.getByLabel('Request URL').inputValue()) !== original) throw Error('badapply');
await p.getByLabel('Review JSON').fill(text);
await p.getByRole('button', { name: 'Add reviewed draft to editor', exact: true }).click();
if (
  (await p.getByLabel('Request URL').inputValue()) !== 'http://127.0.0.1:4320/projects' ||
  starts ||
  saves
)
  throw Error('draftnotlocal');
await p
  .locator('.collection-list')
  .count()
  .catch(() => {});
await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
if ((await p.getByLabel('Request URL').inputValue()) !== original) throw Error('originalchanged');
await p.screenshot({ path: join(out, 'ai-draft-original-preserved.png') });
fs.writeFileSync(
  join(out, 'ai-drafts-proof.json'),
  JSON.stringify(
    {
      testsApplied: 2,
      newDraftReviewed: true,
      unknownFieldsRefused: true,
      originalPreserved: true,
      apiCalls: starts,
      saves,
      investigations: asks,
      externalModels: false,
    },
    null,
    2,
  ),
);
await b.close();
