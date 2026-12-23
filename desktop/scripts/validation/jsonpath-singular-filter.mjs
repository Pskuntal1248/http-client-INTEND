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
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
for (const [q, count, expected] of [
  ["$.data[?(@['id'] == 'prj_001')].name", 1, 'INTEND Workspace'],
  ["$.data[?(@['name'] != 'INTEND Workspace')].name", 1, 'Payments Sandbox'],
  ["$.data[?(@['missing'][0] == 1)].name", 0, ''],
]) {
  if ((await p.locator('.response-filter-controls').getAttribute('open')) === null)
    await p.locator('.response-filter-controls > summary').click();
  await p.getByLabel('Response query', { exact: true }).fill(q);
  await p.getByRole('button', { name: 'Filter', exact: true }).click();
  await p.waitForFunction(
    ({ count, expected }) => {
      const e = document.querySelector('.query-result');
      return e?.textContent.includes(count + ' matches') && e.textContent.includes(expected);
    },
    { count, expected },
  );
}
await p
  .getByLabel('Response query', { exact: true })
  .fill("$.data[?(@['name'] == 'Payments Sandbox')].name");
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.query-result')?.textContent.includes('1 matches'),
);
await p.screenshot({ path: join(out, 'jsonpath-singular-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'jsonpath-singular-light.png') });
await p.getByLabel('Response query', { exact: true }).fill('$.data[?(@[*] == 1)]');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('Filter rejected'),
);
if ((await p.locator('.query-result').count()) || sends !== 1) throw Error('Staleresult/extrasend');
await b.close();
