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
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.getByText('Create test or capture from this response', { exact: true }).click();
await p.getByLabel('Response action target').fill('/data/0/name');
await p.getByRole('button', { name: 'Prepare response assertion draft', exact: true }).click();
const draft = JSON.parse(await p.getByLabel('Response assertion draft').inputValue());
if (draft.expected !== 'INTEND Workspace' || sends !== 1) throw Error('Draftwrong/implicitsend');
await p.getByLabel('Response assertion draft').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'response-test-draft.png') });
await p.getByRole('button', { name: 'Apply reviewed response test', exact: true }).click();
if (sends !== 1) throw Error('Applysent');
await p
  .locator('.request-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
if ((await p.getByLabel('Assertion target').count()) !== 2) throw Error('Notappended');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
const saved = JSON.parse(fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8'));
if (saved.requests[0].assertions[1].expected !== 'INTEND Workspace')
  throw Error('Draftnotpersisted');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(700);
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
if ((await p.locator('.test-results .good').count()) !== 2) throw Error('Testdidnotpass');
await b.close();
