import { chromium } from 'playwright-core';
import fs from 'node:fs';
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
await p.getByText('Private collection URL import', { exact: true }).click();
await p.getByLabel('Private collection URL').fill('http://127.0.0.1:4320/private-collection');
await p.getByLabel('Session import credential').fill('fixture-import-only');
await p.getByRole('button', { name: 'Review private collection download', exact: true }).click();
await p.getByRole('heading', { name: 'Review private collection download', exact: true }).waitFor();
if (fs.existsSync(join(out, 'private-download-count.txt'))) throw Error('Review downloaded');
if (
  (
    await p.getByRole('dialog', { name: 'Review private collection download' }).textContent()
  ).includes('fixture-import-only')
)
  throw Error('Credential displayed');
await p.screenshot({ path: join(out, 'private-import-review-dark.png') });
await p.evaluate(() => {
  document.documentElement.dataset.theme = 'light';
  document.documentElement.style.colorScheme = 'light';
});
await p.screenshot({ path: join(out, 'private-import-review-light.png') });
await p.evaluate(() => {
  document.documentElement.dataset.theme = 'dark';
  document.documentElement.style.colorScheme = 'dark';
});
await p.getByRole('button', { name: 'Cancel private download review', exact: true }).click();
if (fs.existsSync(join(out, 'private-download-count.txt'))) throw Error('Decline downloaded');
await p.getByRole('button', { name: 'Review private collection download', exact: true }).click();
await p.getByRole('button', { name: 'Download reviewed collection once', exact: true }).click();
await p.getByLabel('Review JSON').waitFor();
if (
  fs.readFileSync(join(out, 'private-download-count.txt'), 'utf8') !== '1' ||
  sends ||
  (await p.locator('.tree-request').count()) !== 5
)
  throw Error('Download/apply/send wrong');
await p.screenshot({ path: join(out, 'private-import-content-review.png') });
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.getByRole('button', { name: 'Private imported request', exact: false }).first().waitFor();
if (sends) throw Error('Imported request executed');
const disk = fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8');
if (disk.includes('fixture-import-only')) throw Error('Credential persisted');
if (!(await p.getByRole('button', { name: 'Clear import credential', exact: true }).isVisible()))
  await p.getByText('Private collection URL import', { exact: true }).click();
await p.getByRole('button', { name: 'Clear import credential', exact: true }).click();
await p
  .getByText('Import credential cleared from this editor and backend session. No download.', {
    exact: true,
  })
  .waitFor();
if (await p.getByLabel('Session import credential').inputValue())
  throw Error('Credential not cleared');
await b.close();
console.log(
  'Private collection import: auth wire,decline,one download,separate review,explicit apply,no imported traffic,no credential disk persistence,clear passed',
);
