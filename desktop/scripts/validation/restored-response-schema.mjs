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
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'start_request') sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.locator('.response-view').filter({ hasText: 'INTEND Workspace' }).waitFor();
await p.getByText('Create test or capture from this response', { exact: true }).click();
await p
  .getByRole('button', { name: 'Prepare observed response schema draft', exact: true })
  .click();
await p.getByLabel('Response assertion draft').waitFor();
const draft = JSON.parse(await p.getByLabel('Response assertion draft').inputValue());
if (
  draft.operator !== 'schema' ||
  draft.expected.includes('INTEND Workspace') ||
  draft.expected.includes('prj_') ||
  draft.expected.includes('required') ||
  draft.expected.includes('additionalProperties')
)
  throw Error('Draftinventedconstraintorvalue');
if (sends !== 1) throw Error('Draftsent');
await p.getByLabel('Observed schema draft').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'response-schema-review.png') });
await p.getByRole('button', { name: 'Apply reviewed response test', exact: true }).click();
await p.keyboard.press('Control+s');
if (sends !== 1) throw Error('Applysent');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.locator('.response-view').filter({ hasText: 'INTEND Workspace' }).waitFor();
await p.locator('#response-tab-Tests').click();
await p.screenshot({ path: join(out, 'response-schema-result.png') });
const w = JSON.parse(fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8'));
if (w.requests[0].assertions.at(-1).operator !== 'schema' || sends !== 2)
  throw Error('Notpersisted');
await b.close();
