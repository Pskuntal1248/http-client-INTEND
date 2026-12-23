import { chromium } from 'playwright-core';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1300 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0;
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['start_request', 'ask_agent'].includes(r.postDataJSON().command)
  )
    sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
const original = await p.getByLabel('Request URL').inputValue();
await p.locator('.collection-import-options').evaluate((e) => (e.open = true));
await p.getByRole('button', { name: 'Export', exact: true }).click();
const download = p.getByRole('button', { name: 'Download reviewed file', exact: true });
if (!(await download.isDisabled())) throw Error('Unreviewed download enabled');
const editor = p.getByLabel('Review JSON', { exact: true });
const w = JSON.parse(await editor.inputValue());
w.requests[0].headers = [
  { key: 'Authorization', value: 'Bearer UNIQUE_FIXTURE_SECRET', enabled: true, secret: true },
];
await editor.fill(JSON.stringify(w, null, 2));
await p.getByRole('button', { name: 'Scan exact export copy', exact: true }).click();
await p
  .getByRole('button', { name: 'Clear candidate at /requests/0/headers/0/value', exact: true })
  .waitFor();
if (!(await download.isDisabled())) throw Error('Scan autoapproved');
await p.locator('.export-safety').screenshot({ path: join(out, 'export-findings-dark.png') });
await p
  .getByRole('button', { name: 'Clear candidate at /requests/0/headers/0/value', exact: true })
  .click();
if (JSON.parse(await editor.inputValue()).requests[0].headers[0].value !== '')
  throw Error('Copy not cleared');
await p.getByRole('button', { name: 'Scan exact export copy', exact: true }).click();
await p.getByLabel('Approve exact export safety review').check();
await p.locator('.export-safety').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'export-safety-dark.png') });
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.waitForTimeout(350);
await p.screenshot({ path: join(out, 'export-safety-light.png') });
await editor.fill((await editor.inputValue()) + ' ');
if (!(await download.isDisabled())) throw Error('Edited review still approved');
await p.getByRole('button', { name: 'Scan exact export copy', exact: true }).click();
await p.getByLabel('Approve exact export safety review').check();
await p.getByLabel('Include saved folder values (plaintext, may be private)').click();
await p.waitForFunction(() => document.querySelector('.export-folder-values input')?.checked);
if (!(await download.isDisabled())) throw Error('Folder inclusion retained approval');
await p.getByRole('button', { name: 'Scan exact export copy', exact: true }).click();
await p.getByLabel('Approve exact export safety review').check();
const ready = p.waitForEvent('download');
await download.click();
const d = await ready,
  path = join(out, 'reviewed-safe-workspace.json');
await d.saveAs(path);
if (readFileSync(path, 'utf8').includes('UNIQUE_FIXTURE_SECRET'))
  throw Error('Private candidate survived clear');
await p.locator('.collection-import-options').evaluate((e) => (e.open = true));
await p.getByRole('button', { name: 'Export', exact: true }).click();
if (!(await download.isDisabled())) throw Error('Reopened export retained approval');
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
if ((await p.getByLabel('Request URL').inputValue()) !== original || sends)
  throw Error('Export modified source or sent');
await b.close();
