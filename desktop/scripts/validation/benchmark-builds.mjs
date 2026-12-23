import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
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
let calls = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('benchmark_run')) calls++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Benchmark', exact: true }).click();
await p.getByLabel('Benchmark samples').fill('4');
await p.getByLabel('Benchmark concurrency').fill('2');
async function measure() {
  await p.getByRole('button', { name: 'Review repeated traffic', exact: true }).click();
  await p.getByLabel('Approve benchmark traffic').check();
  await p.getByRole('button', { name: 'Run reviewed benchmark', exact: true }).click();
  await p.getByLabel('Benchmark report').waitFor();
  return JSON.parse(await p.getByLabel('Benchmark report').inputValue());
}
const first = await measure();
await p.getByText('Compare measured builds', { exact: true }).click();
await p.getByLabel('Baseline build label').fill('build-A');
await p.getByRole('button', { name: 'Pin measured baseline', exact: true }).click();
await p.getByLabel('Benchmark report').fill('{"p50Ms":999999}');
const second = await measure();
await p.getByLabel('Current build label').fill('build-B');
await p.getByRole('button', { name: 'Compare measured builds', exact: true }).click();
const report = JSON.parse(await p.getByLabel('Build comparison report').inputValue());
if (
  report.beforeBuild !== 'build-A' ||
  report.afterBuild !== 'build-B' ||
  report.changes.find((c) => c.metric === 'p50Ms').before !== first.p50Ms ||
  report.changes.find((c) => c.metric === 'p50Ms').after !== second.p50Ms ||
  calls !== 2
)
  throw Error('Comparison uses edited report or sent traffic');
const download = p.waitForEvent('download');
await p.getByRole('button', { name: 'Download reviewed build comparison', exact: true }).click();
const d = await download;
await d.saveAs(join(out, 'comparison.json'));
if (JSON.parse(fs.readFileSync(join(out, 'comparison.json'))).kind !== report.kind)
  throw Error('Download wrong');
await p
  .getByRole('button', { name: 'Download reviewed build comparison', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'benchmark-builds-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(350);
await p.screenshot({ path: join(out, 'benchmark-builds-light.png') });
await p.getByLabel('Baseline build label').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'benchmark-builds-controls-light.png') });
await p.getByLabel('Switch to dark theme').click();
await p.waitForTimeout(350);
await p.getByLabel('Baseline build label').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'benchmark-builds-controls-dark.png') });
await p.getByLabel('Benchmark concurrency').fill('1');
if (await p.getByLabel('Build comparison report').count())
  throw Error('Old comparison retained on configuration change');
await measure();
await p.getByRole('button', { name: 'Compare measured builds', exact: true }).click();
await p
  .getByText(/Request, resolved configuration, credentials, count or concurrency differ/)
  .waitFor();
if (await p.getByLabel('Build comparison report').count())
  throw Error('Mismatched comparison retained');
fs.writeFileSync(
  join(out, 'benchmark-builds-results.json'),
  JSON.stringify({
    twoActualMeasurements: true,
    editableReportNotSource: true,
    metricsExact: true,
    noCompareTraffic: true,
    download: true,
    mismatchRefused: true,
  }),
);
await b.close();
