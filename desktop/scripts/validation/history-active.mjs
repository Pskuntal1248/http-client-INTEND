import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage();
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/slow-body');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByRole('button', { name: 'Stop', exact: true }).waitFor();
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.locator('.history-item').first().click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('Stop the active request'),
);
if (await p.locator('.history-response-body').count())
  throw Error('Active request replaced by history');
await p.getByRole('button', { name: 'Collections', exact: true }).click();
await p.getByRole('button', { name: 'Stop', exact: true }).click();
fs.writeFileSync(
  join(out, 'history-active-proof.json'),
  JSON.stringify({ activeRunProtected: true, historyDoesNotReplaceActive: true }, null, 2),
);
await b.close();
