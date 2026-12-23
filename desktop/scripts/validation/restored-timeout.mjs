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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/slow-body');
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByLabel('Overall request timeout').fill('300');
await p.keyboard.press('Control+s');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p
  .getByText('Overall request timeout reached (300 ms). No retry performed.', { exact: true })
  .waitFor();
await p.screenshot({ path: join(out, 'overall-timeout.png') });
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
if ((await p.getByLabel('Overall request timeout').inputValue()) !== '300')
  throw Error('Timeout not saved');
await b.close();
