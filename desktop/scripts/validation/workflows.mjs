import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: true,
});
await page.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let promptValue = '';
page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(promptValue) : d.accept()));
const check = (ok, m) => {
  if (!ok) throw Error(m);
};
await page.goto('http://127.0.0.1:1420');
await page.waitForTimeout(500);
promptValue = 'Project contracts';
await page.getByRole('button', { name: 'Actions for Project API', exact: true }).click();
await page.getByRole('menuitem', { name: 'Rename collection' }).click();
await page
  .getByRole('dialog', { name: 'Rename collection' })
  .getByLabel('Collection name')
  .fill(promptValue);
await page
  .getByRole('dialog', { name: 'Rename collection' })
  .getByRole('button', { name: 'Rename collection' })
  .click();
check(
  await page
    .getByRole('button', { name: 'Actions for Project contracts', exact: true })
    .isVisible(),
  'collection rename failed',
);
check((await page.locator('.tree-request').count()) === 5, 'rename dropped requests');
await page.getByTitle('Toggle Project contracts', { exact: true }).click();
check((await page.locator('.tree-request').count()) === 2, 'collapse failed');
await page.getByTitle('Toggle Project contracts', { exact: true }).click();
await page.getByRole('button', { name: 'List projects', exact: false }).first().click();
await page.getByRole('button', { name: 'Send', exact: true }).click();
await page.waitForTimeout(750);
await page.getByLabel('Response format').click();
await page.getByRole('option', { name: 'Raw text', exact: true }).click();
check(
  !(await page.locator('.response-view pre').innerText()).includes('\n'),
  'raw formatting altered',
);
await page.getByLabel('Response format').click();
await page.getByRole('option', { name: 'Pretty JSON', exact: true }).click();
check((await page.locator('.response-view pre').innerText()).includes('\n'), 'pretty JSON missing');
await page.getByLabel('Search response').fill('INTEND');
check((await page.locator('.response-view mark').count()) > 0, 'search highlight missing');
await page.screenshot({ path: join(output, 'response-inspection.png'), fullPage: true });
const dl = page.waitForEvent('download');
await page.getByRole('button', { name: 'Save response', exact: true }).click();
await page
  .getByRole('dialog', { name: 'Save response', exact: true })
  .getByRole('button', { name: 'Save file', exact: true })
  .click();
const download = await dl;
await download.saveAs(join(output, 'response-preview.txt'));
check(
  fs.readFileSync(join(output, 'response-preview.txt'), 'utf8').includes('INTEND Workspace'),
  'download not actual response',
);
// Make first request deliberately fail an assertion, so default runner policy stops.
await page
  .locator('.request-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await page.getByLabel('Expected value').fill('201');
await page.getByTitle('Runner', { exact: true }).click();
await page.getByRole('button', { name: 'Run collection', exact: true }).click();
await page.getByRole('button', { name: 'Start collection run', exact: true }).click();
await page.waitForTimeout(1100);
check(
  (await page.locator('.runner-log').innerText()).includes(
    'Stopped on request or assertion failure',
  ),
  'stop policy failed',
);
await page.getByRole('button', { name: 'Review run report', exact: true }).click();
let report = JSON.parse(await page.getByLabel('Review JSON').inputValue());
check(
  report.requests.length === 1 && report.summary.failed === 1 && !report.complete,
  'runner continued past failing request',
);
check(
  !JSON.stringify(report).includes('127.0.0.1') &&
    !JSON.stringify(report).includes('INTEND Workspace'),
  'report leaked URL/body',
);
await page.screenshot({ path: join(output, 'runner-report.png'), fullPage: true });
await page.getByRole('button', { name: 'Cancel', exact: true }).click();
await page.getByTitle('Collections', { exact: true }).click();
await page.getByRole('button', { name: 'Actions for Realtime', exact: true }).click();
await page.getByRole('menuitem', { name: 'Delete collection' }).click();
await page
  .getByRole('dialog', { name: 'Delete collection?' })
  .getByRole('button', { name: 'Delete collection' })
  .click();
check((await page.locator('.tree-request').count()) === 3, 'delete not whole collection');
await page.getByRole('button', { name: 'Save changes', exact: true }).click();
await page.waitForTimeout(250);
await page.reload();
await page.waitForTimeout(500);
check(
  await page
    .getByRole('button', { name: 'Actions for Project contracts', exact: true })
    .isVisible(),
  'renamed collection not persisted',
);
check((await page.locator('.tree-request').count()) === 3, 'deleted collection reappeared');
fs.writeFileSync(
  join(output, 'workflow-checks.json'),
  JSON.stringify(
    {
      renameWhole: true,
      collapse: true,
      deleteWhole: true,
      persist: true,
      prettyRaw: true,
      responseSearch: true,
      responseDownload: true,
      stopOnAssertion: true,
      reportRedaction: true,
    },
    null,
    2,
  ),
);
await browser.close();
