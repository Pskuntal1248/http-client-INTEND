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
let starts = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) starts++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://target.invalid/proxy-test');
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByLabel('HTTP proxy URL').fill('http://127.0.0.1:4320');
let review = '';
p.once('dialog', async (d) => {
  review = d.message();
  await d.dismiss();
});
await p.getByRole('button', { name: 'Send', exact: true }).click();
if (starts || !review.includes('Proxy operator')) throw Error('Proxyreviewmissing');
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
if (!JSON.parse(await p.locator('.code-preview pre').innerText()).proxyFixture || starts !== 1)
  throw Error('Proxy failed');
await p.getByLabel('HTTP proxy URL').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'proxy.png') });
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
if (!fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8').includes('http://127.0.0.1:4320'))
  throw Error('Proxy notsaved');
await b.close();
