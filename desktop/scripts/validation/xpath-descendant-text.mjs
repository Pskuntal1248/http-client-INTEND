import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1100 } });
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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/xml-query');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.locator('.response-filter-controls > summary').click();
await p.getByLabel('Response query language', { exact: true }).click();
await p.getByRole('option', { name: 'XPath', exact: true }).click({ force: true });
await p.getByLabel('Response query', { exact: true }).fill('//text()[1]');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.query-result')?.textContent.includes('3 matches'),
);
await p.screenshot({ path: join(out, 'xpath-descendant-text-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'xpath-descendant-text-light.png') });
await p.getByLabel('Response query', { exact: true }).fill('//text()[0]');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('Filter rejected'),
);
if ((await p.locator('.query-result').count()) || sends !== 1) throw Error('Staleresult/extrasend');
await b.close();
