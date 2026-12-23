import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/echo-query?secret=PRIVATE');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('PRIVATE'),
);
await p.getByText('Prepare bug report', { exact: true }).click();
await p.getByLabel('Bug expected behavior').fill('Should return a documented response');
await p.getByLabel('Bug reproduction steps').fill('Send one request after local setup');
await p.getByRole('button', { name: 'Prepare bug report draft', exact: true }).click();
const draft = await p.getByLabel('Review bug report').inputValue();
if (
  draft.includes('PRIVATE') ||
  !draft.includes('Observed HTTP status: 200') ||
  !draft.includes('Should return a documented response')
)
  throw Error('Wrong report ' + draft);
await p.getByLabel('Review bug report').fill(draft + '\nReviewed locally.');
const download = p.waitForEvent('download');
await p.getByRole('button', { name: 'Download reviewed bug report', exact: true }).click();
const d = await download;
const path = join(out, d.suggestedFilename());
await d.saveAs(path);
if (fs.readFileSync(path, 'utf8') !== draft + '\nReviewed locally.' || sends !== 1)
  throw Error('Wrong download or implicit request');
await p.getByLabel('Review bug report').evaluate((e) => (e.scrollTop = 0));
await p
  .getByRole('button', { name: 'Download reviewed bug report', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'bug-report-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(350);
await p.getByLabel('Review bug report').evaluate((e) => (e.scrollTop = 0));
await p
  .getByRole('button', { name: 'Download reviewed bug report', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'bug-report-light.png') });
await p.getByRole('button', { name: 'Prepare runnable companion', exact: true }).click();
const companion = await p.getByLabel('Review runnable companion').inputValue();
if (companion.includes('PRIVATE')) throw Error('Companion private leak');
const file = join(out, 'reproduce-api.py');
fs.writeFileSync(file, companion);
const dry = execFileSync('python3', [file], { encoding: 'utf8' });
if (!dry.includes('No request sent')) throw Error('Dry run unsafe');
const actual = JSON.parse(
  execFileSync('python3', [file, '--send'], {
    encoding: 'utf8',
    env: { ...process.env, REPRO_URL: 'http://127.0.0.1:4320/projects' },
  }),
);
if (actual.status !== 200 || !actual.bytesRead) throw Error('Local reproduction failed');
const dl = p.waitForEvent('download');
await p.getByRole('button', { name: 'Download reviewed runnable companion', exact: true }).click();
await (await dl).saveAs(join(out, 'downloaded-repro.py'));
if (fs.readFileSync(join(out, 'downloaded-repro.py'), 'utf8') !== companion)
  throw Error('Wrong companion download');
await p
  .getByRole('button', { name: 'Download reviewed runnable companion', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'runnable-companion-light.png') });
await p.getByLabel('Switch to dark theme').click();
await p.waitForTimeout(350);
await p.screenshot({ path: join(out, 'runnable-companion-dark.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed');
if (await p.getByLabel('Review bug report').count())
  throw Error('Stale report remained after request edit');
if (sends !== 1) throw Error('Unexpected send');
fs.writeFileSync(
  join(out, 'bug-report-results.json'),
  JSON.stringify({
    matchingResponse: true,
    privateValueExcluded: true,
    editableReviewedDownload: true,
    noImplicitSend: true,
    staleEditorExcluded: true,
  }),
);
await b.close();
