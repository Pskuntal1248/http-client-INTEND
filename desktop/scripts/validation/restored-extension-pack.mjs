import { chromium } from 'playwright-core';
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
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: /Tests/ }).click();
await p.getByText('Data-only assertion extension pack', { exact: true }).click();
const pack = {
  version: 1,
  name: 'Fixture checks',
  assertions: [
    { target: '$.data[-1].name', operator: 'jsonpathEquals', expected: '["Payments Sandbox"]' },
  ],
};
await p
  .getByLabel('Assertion extension pack')
  .fill(JSON.stringify({ ...pack, script: 'not-executed' }));
await p.getByRole('button', { name: 'Review pack additions', exact: true }).click();
await p
  .getByText('Error: Use version1,name1..100 and1..100assertions only', { exact: true })
  .waitFor();
if ((await p.getByLabel('Assertion pack before and after').count()) || sends)
  throw Error('Unknownnotrefused');
await p.getByLabel('Assertion extension pack').fill(JSON.stringify(pack, null, 2));
await p.getByRole('button', { name: 'Review pack additions', exact: true }).click();
const r = JSON.parse(await p.getByLabel('Assertion pack before and after').inputValue());
if (r.before.length !== 1 || r.after.length !== 2 || sends) throw Error('Reviewwrong');
await p.getByLabel('Assertion pack before and after').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'extension-pack-review.png') });
await p.getByRole('button', { name: 'Append reviewed pack assertions', exact: true }).click();
await p
  .getByText('Assertions appended locally. Save and Send are separate.', { exact: true })
  .waitFor();
await p.keyboard.press('Control+s');
if (sends) throw Error('ImplicitSend');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.locator('.response-options').getByRole('tab', { name: /Tests/ }).click();
await p.waitForFunction(() => document.querySelectorAll('.test-results .good').length === 2);
if (sends !== 1) throw Error('Extratraf');
await p.screenshot({ path: join(out, 'extension-pack-tests.png') });
await b.close();
