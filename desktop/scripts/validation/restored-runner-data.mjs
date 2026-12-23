import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
let sends = [];
p.on('request', (r) => {
  try {
    const d = JSON.parse(r.postData() || '{}');
    if (d.command === 'start_request') sends.push(d.args);
  } catch {}
});
await p.getByTitle('Runner', { exact: true }).click();
await p.getByLabel('Runner data file').setInputFiles({
  name: 'rows.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from('NAME,FLAG\nFirst,true\nSecond,false'),
});
if (sends.length) throw Error('Data upload sent request');
await p.screenshot({ path: join(out, 'runner-data-loaded.png') });
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.getByRole('button', { name: 'Review run report', exact: true }).waitFor();
if (sends.length !== 6) {
  console.log(await p.locator('.runner-log').innerText());
  console.log(await p.locator('[role=status]').allTextContents());
  throw Error('Expected6sends got' + sends.length);
}
if (
  sends[0].environment.values.find((x) => x.key === 'NAME').value !== 'First' ||
  sends[3].environment.values.find((x) => x.key === 'NAME').value !== 'Second'
)
  throw Error('Data overrides wrong');
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
const report = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  report.requests.length !== 6 ||
  report.requests[3].dataRow !== 2 ||
  JSON.stringify(report).includes('Second') ||
  JSON.stringify(report).includes('127.0.0.1')
)
  throw Error('Report row identity/privacy');
await p.screenshot({ path: join(out, 'runner-data-report.png') });
const download = p.waitForEvent('download');
await p.getByRole('button', { name: 'Download reviewed HTML report' }).click();
await (await download).saveAs(join(out, 'runner-report.html'));
await p.keyboard.press('Control+s');
await p.waitForTimeout(250);
const stored = fs.readFileSync(join(out, 'data', 'workspace-v3.json'), 'utf8');
if (stored.includes('First') || stored.includes('Second')) throw Error('Data persisted');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByTitle('Runner', { exact: true }).click();
if (await p.getByRole('button', { name: 'Clear data', exact: true }).count())
  throw Error('Data survived reload');
fs.writeFileSync(
  join(out, 'runner-data-results.json'),
  JSON.stringify({ sends: sends.length, rows: 2, report: true, sessionOnly: true, html: true }),
);
await b.close();
