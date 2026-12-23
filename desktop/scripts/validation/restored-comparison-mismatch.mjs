import { renameRequest } from './request-actions.mjs';
import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/comparison-json');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('OLD_PRIVATE'),
);
await renameRequest(p, 'Changed configuration');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('NEW_PRIVATE'),
);
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.getByText('Compare retained responses', { exact: true }).click();
const ids = await p
  .getByLabel('Before response run')
  .locator('option')
  .evaluateAll((es) => es.map((e) => e.value).filter(Boolean));
await p.getByLabel('Before response run').selectOption(ids[1]);
await p.getByLabel('After response run').selectOption(ids[0]);
await p.getByRole('button', { name: 'Pin selected before run', exact: true }).click();
await p.getByRole('button', { name: 'Compare exact runs offline', exact: true }).click();
await p
  .getByText(
    'Error: Pinned comparison configuration differs or is unavailable. Request, environment, folder/session values may have changed. Send two matching configurations and review again.',
    { exact: true },
  )
  .waitFor();
if (await p.getByLabel('Retained response comparison').count()) throw Error('Mismatch gave report');
await p.screenshot({ path: join(out, 'comparison-pinned-mismatch.png') });
await b.close();
