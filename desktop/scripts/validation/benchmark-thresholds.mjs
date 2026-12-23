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
await p.getByRole('tab', { name: 'Performance', exact: true }).click();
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
await p.getByLabel('Allowed p95 increase (%)').fill('0');
await p.getByRole('button', { name: 'Evaluate observation thresholds', exact: true }).click();
const threshold = JSON.parse(await p.getByLabel('Build comparison report').inputValue());
if (
  threshold.kind !== 'measured-observation-thresholds-v1' ||
  threshold.thresholds.p95IncreasePercent !== 0 ||
  threshold.comparison.beforeBuild !== 'build-A' ||
  calls !== 2
)
  throw Error('Threshold report mismatch/traffic');
const download = p.waitForEvent('download');
await p.getByRole('button', { name: 'Download reviewed build comparison', exact: true }).click();
await (await download).saveAs(join(out, 'threshold-report.json'));
await p.locator('.benchmark-thresholds').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'benchmark-thresholds-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'benchmark-thresholds-light.png') });
await p.getByLabel('Threshold observation result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'benchmark-threshold-result-light.png') });
await p.getByLabel('Allowed p95 increase (%)').fill('15');
if (await p.getByLabel('Build comparison report').count())
  throw Error('Stale threshold report retained');
fs.writeFileSync(
  join(out, 'benchmark-threshold-results.json'),
  JSON.stringify({
    twoActualMeasurements: true,
    editableReportNotSource: true,
    noThresholdTraffic: true,
    download: true,
    changingLimitsInvalidates: true,
  }),
);
await b.close();
