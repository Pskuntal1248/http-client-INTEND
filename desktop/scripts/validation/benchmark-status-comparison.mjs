import { chromium } from 'playwright-core';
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
let calls = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('benchmark_run')) calls++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/benchmark-mixed');
await p.locator('.request-options').getByRole('tab', { name: 'Benchmark', exact: true }).click();
await p.getByLabel('Benchmark samples').fill('4');
await p.getByRole('button', { name: 'Review repeated traffic', exact: true }).click();
await p.getByLabel('Approve benchmark traffic').waitFor();
if (calls) throw Error('Review traffic');
await p.getByLabel('Approve benchmark traffic').check();
await p.getByRole('button', { name: 'Run reviewed benchmark', exact: true }).click();
await p.getByLabel('Benchmark report', { exact: true }).waitFor();
const report = JSON.parse(await p.getByLabel('Benchmark report', { exact: true }).inputValue());
if (
  report.completedTransports !== 4 ||
  report.httpErrorStatuses !== 2 ||
  report.latencyByStatus.http2xx3xx.count !== 2 ||
  report.latencyByStatus.http4xx5xx.count !== 2 ||
  report.latencyByStatus.otherCompletedStatus.count !== 0 ||
  report.latencyByStatus.otherCompletedStatus.p95Ms !== undefined ||
  JSON.stringify(report).includes('PRIVATE_BENCHMARK_MIXED') ||
  calls !== 1
)
  throw Error('Population/report/privacy wrong');
await p.getByText('Compare measured builds', { exact: true }).click();
await p.getByLabel('Baseline build label').fill('fixture-before');
await p.getByRole('button', { name: 'Pin measured baseline', exact: true }).click();
await p.getByRole('button', { name: 'Review repeated traffic', exact: true }).click();
await p.getByLabel('Approve benchmark traffic').check();
await p.getByRole('button', { name: 'Run reviewed benchmark', exact: true }).click();
await p.getByLabel('Benchmark report', { exact: true }).waitFor();
await p.getByLabel('Current build label').fill('fixture-after');
await p.getByRole('button', { name: 'Compare measured builds', exact: true }).click();
await p.getByLabel('Build comparison report').waitFor();
const comparison = JSON.parse(await p.getByLabel('Build comparison report').inputValue());
if (
  comparison.statusPopulations.rows[0].beforeCount !== 2 ||
  comparison.statusPopulations.rows[0].afterCount !== 2 ||
  comparison.statusPopulations.rows[2].state !== 'empty-population' ||
  calls !== 2
)
  throw Error('Population comparison incorrect/implicittraffic');
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let n = 0; n < 18; n++) await p.keyboard.press('ArrowDown');
await p.getByLabel('Build status population comparison').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'benchmark-status-comparison-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1000);
await p.screenshot({ path: join(out, 'benchmark-status-comparison-light.png') });
await p.getByLabel('Current build label').fill('changed');
if (await p.getByLabel('Build status population comparison').count())
  throw Error('Stale comparison');
await b.close();
