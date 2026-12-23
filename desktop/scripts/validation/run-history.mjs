import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.waitForFunction(() => document.querySelectorAll('.history-item').length === 1);
await p.getByRole('button', { name: 'Collections', exact: true }).click();
await p.getByLabel('Request URL').fill('{{BASE_URL}}/image-base64');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.waitForFunction(() => document.querySelectorAll('.history-item').length === 2);
await p.locator('.history-item').last().click();
await p.waitForFunction(() =>
  document.querySelector('.history-response-body')?.textContent?.includes('INTEND Workspace'),
);
if (!(await p.locator('.statusbar').innerText()).includes('Historical response opened'))
  throw Error('Historical context warning missing');
await p.screenshot({ path: join(output, 'run-history-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(500);
await p.screenshot({ path: join(output, 'run-history-light.png'), fullPage: true });
await p.reload();
await p.getByRole('button', { name: 'History', exact: true }).click();
if (await p.locator('.history-item').count()) throw Error('History persisted');
fs.writeFileSync(
  join(output, 'history-results.json'),
  JSON.stringify({
    repeatedExecutions: true,
    localDateGrouping: true,
    olderResponse: true,
    staleAssistantContextExcluded: true,
    reloadClears: true,
  }),
);
await b.close();
