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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/slow-headers');
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByLabel('Response header timeout').fill('250');
await p.getByLabel('Overall request timeout').fill('5000');
await p.keyboard.press('Control+s');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
if ((await p.getByLabel('Response header timeout').inputValue()) !== '250')
  throw Error('Notpersisted');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p
  .getByText('Response header timeout reached (250 ms). No automatic retry performed.', {
    exact: true,
  })
  .waitFor();
await p.screenshot({ path: join(out, 'header-timeout.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/slow-body');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
if (!(await p.locator('.response-view').innerText()).includes('partiallate') || sends !== 2)
  throw Error('Headerdeadlinetimedbody/extracalls');
await p.screenshot({ path: join(out, 'header-timeout-body-complete.png') });
await b.close();
