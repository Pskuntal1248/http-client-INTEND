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
await p.locator('.request-options').getByRole('tab', { name: /Tests/ }).click();
await p.getByLabel('Assertion target').fill('$.data[::-1].name');
await p.locator('.assertion-row .intend-select').click();
await p.getByRole('option', { name: 'jsonpathEquals', exact: true }).click();
await p
  .getByLabel('Expected ordered JSON selections')
  .fill('["Payments Sandbox","INTEND Workspace"]');
await p.keyboard.press('Control+s');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.locator('.response-options').getByRole('tab', { name: /Tests/ }).click();
await p.waitForFunction(() =>
  document.querySelector('.test-results .good')?.textContent.includes('ordered selections equal'),
);
await p.screenshot({ path: join(out, 'jsonpath-assertion-pass.png') });
await p.locator('.request-options').getByRole('tab', { name: /Tests/ }).click();
await p.getByLabel('Expected ordered JSON selections').fill('["wrong-private-expected"]');
await p.keyboard.press('Control+s');
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.getByRole('button', { name: 'Review run report', exact: true }).waitFor();
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
const report = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  report.requests.length !== 1 ||
  report.summary.failed !== 1 ||
  report.requests[0].failures[0].state !== 'violated' ||
  JSON.stringify(report).includes('wrong-private-expected') ||
  JSON.stringify(report).includes('INTEND Workspace') ||
  sends !== 2
)
  throw Error('Runnerstop/privacy/reportwrong');
await p.screenshot({ path: join(out, 'jsonpath-assertion-report.png') });
await b.close();
