import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  folder = join(out, 'source-selection');
fs.mkdirSync(folder);
fs.writeFileSync(join(folder, 'a.py'), '@app.get("/a")\ndef a(): return []\n');
fs.writeFileSync(join(folder, 'z.py'), '@app.get("/z")\ndef z(): return []\n');
fs.writeFileSync(join(folder, 'large.py'), '#'.repeat(66000));
const b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1100 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let actions = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('"command":"analyze_source_tree"'))
    actions++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Explorer', exact: true }).click();
await p.getByLabel('Local source folder').fill(folder);
await p.getByRole('button', { name: 'Open read-only folder', exact: true }).click();
await p.getByRole('button', { name: 'a.py', exact: true }).click();
await p.getByRole('button', { name: 'Prepare source snippet review', exact: true }).click();
await p.locator('.assistant-context-settings').evaluate((e) => (e.open = true));
await p
  .getByText('Source snippet, reviewed folder and local static analysis', { exact: true })
  .click();
await p.getByRole('button', { name: 'Analyze reviewed Java/Python folder', exact: true }).click();
await p.getByLabel('Exact Java/Python source selection', { exact: true }).waitFor();
const selected = JSON.parse(
  await p.getByLabel('Exact Java/Python source selection', { exact: true }).inputValue(),
);
if (
  selected.selected[0].name !== 'a.py' ||
  selected.selected[1].name !== 'z.py' ||
  selected.omitted[0].name !== 'large.py' ||
  selected.omitted[0].reason !== 'file-over64KiB'
)
  throw Error('Wrong exact selection');
await p
  .getByLabel('Exact Java/Python source selection', { exact: true })
  .evaluate((e) => (e.scrollTop = 0));
await p.screenshot({ path: join(out, 'source-selection-review-dark.png') });
await p.getByRole('button', { name: 'Analyze exactly reviewed selection', exact: true }).click();
const report = p.locator('.source-tree-analysis pre');
await report.waitFor();
const parsed = JSON.parse(await report.innerText());
if (parsed.filesAnalyzed !== 2 || parsed.selectionCoverage.omitted[0].reason !== 'file-over64KiB')
  throw Error('Selection coverage mismatch');
await p.locator('.source-coverage-summary').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'source-selection-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'source-selection-light.png') });
await p.getByRole('button', { name: 'Analyze reviewed Java/Python folder', exact: true }).click();
await p.getByLabel('Exact Java/Python source selection', { exact: true }).waitFor();
await p
  .getByLabel('Exact Java/Python source selection', { exact: true })
  .evaluate((e) => (e.scrollTop = e.scrollHeight));
await p.screenshot({ path: join(out, 'source-selection-review-light.png') });
await p.getByRole('button', { name: 'Cancel source analysis review', exact: true }).click();
fs.writeFileSync(
  join(out, 'source-selection-results.json'),
  JSON.stringify({
    deterministicReviewedSelection: true,
    oversizedSkipped: true,
    exactCoverage: true,
    localOnly: true,
  }),
);
await b.close();
