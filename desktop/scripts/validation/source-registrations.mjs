import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  folder = join(out, 'source-selection');
fs.mkdirSync(folder);
fs.writeFileSync(
  join(folder, 'a.py'),
  'from fastapi import APIRouter\nrouter=APIRouter(prefix="/api")\n@router.get("/a")\ndef a(): return []\n',
);
fs.writeFileSync(
  join(folder, 'z.py'),
  'from a import router\napp.include_router(router,prefix="/v1")\napp.include_router(router,prefix="/v2")\n',
);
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
await p.locator('.collection-tree .tree-request').first().click();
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
await p.screenshot({ path: join(out, 'source-registrations-review-dark.png') });
await p.getByRole('button', { name: 'Analyze exactly reviewed selection', exact: true }).click();
const report = p.locator('.source-tree-analysis pre');
await report.waitFor();
const parsed = JSON.parse(await report.innerText());
if (
  parsed.routes.length !== 2 ||
  parsed.routes[0].path !== '/v1/api/a' ||
  parsed.routes[1].path !== '/v2/api/a' ||
  !parsed.routes[0].confidence.includes('candidates only') ||
  parsed.filesAnalyzed !== 2 ||
  parsed.selectionCoverage.omitted[0].reason !== 'file-over64KiB'
)
  throw Error('Selection coverage mismatch');
await p.setViewportSize({ width: 1440, height: 1500 });
await p.locator('.agent-panel').evaluate((e) => e.style.setProperty('--assistant-width', '600px'));
await report.scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'source-registrations-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'source-registrations-light.png') });
await p.getByRole('button', { name: 'Analyze reviewed Java/Python folder', exact: true }).click();
await p.getByLabel('Exact Java/Python source selection', { exact: true }).waitFor();
await p
  .getByLabel('Exact Java/Python source selection', { exact: true })
  .evaluate((e) => (e.scrollTop = e.scrollHeight));
await p.screenshot({ path: join(out, 'source-registrations-review-light.png') });
await p.getByRole('button', { name: 'Cancel source analysis review', exact: true }).click();
fs.writeFileSync(
  join(out, 'source-registrations-results.json'),
  JSON.stringify({
    deterministicReviewedSelection: true,
    oversizedSkipped: true,
    exactCoverage: true,
    localOnly: true,
  }),
);
await b.close();
