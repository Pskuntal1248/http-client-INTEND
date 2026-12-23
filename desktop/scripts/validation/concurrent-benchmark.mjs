import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Benchmark', exact: true }).click();
await p.getByLabel('Benchmark samples').fill('8');
await p.getByLabel('Benchmark concurrency').fill('4');
await p.getByRole('button', { name: 'Review repeated traffic', exact: true }).click();
await p.getByLabel('Approve benchmark traffic').check();
await p.screenshot({ path: join(out, 'benchmark-review.png') });
await p.getByRole('button', { name: 'Run reviewed benchmark', exact: true }).click();
await p.getByLabel('Benchmark report').waitFor();
const report = JSON.parse(await p.getByLabel('Benchmark report').inputValue());
if (
  report.samples.length !== 8 ||
  report.completedTransports !== 8 ||
  report.concurrency !== 4 ||
  !report.p90Ms ||
  !report.p99Ms ||
  !(report.bytesPerSecond > 0) ||
  JSON.stringify(report).includes('http://')
)
  throw Error('Bad benchmarkreport');
await p
  .getByRole('button', { name: 'Download reviewed benchmark report', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'concurrent-benchmark-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p
  .getByRole('button', { name: 'Download reviewed benchmark report', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'concurrent-benchmark-light.png') });
await p.getByLabel('Benchmark report').fill(JSON.stringify({ ...report, reviewed: true }, null, 2));
const [download] = await Promise.all([
  p.waitForEvent('download'),
  p.getByRole('button', { name: 'Download reviewed benchmark report', exact: true }).click(),
]);
await download.saveAs(join(out, 'benchmark-report.json'));
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/slow-body');
await p.getByRole('button', { name: 'Review repeated traffic', exact: true }).click();
await p.getByLabel('Approve benchmark traffic').check();
await p.getByRole('button', { name: 'Run reviewed benchmark', exact: true }).click();
await p.getByRole('button', { name: 'Stop benchmark', exact: true }).click();
await p.getByLabel('Benchmark report').waitFor();
const cancelled = JSON.parse(await p.getByLabel('Benchmark report').inputValue());
if (!cancelled.cancelled || cancelled.completedSamples > 4) throw Error('Cancel failed');
await b.close();
