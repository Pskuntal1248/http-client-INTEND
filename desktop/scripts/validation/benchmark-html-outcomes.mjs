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
const download = p.waitForEvent('download');
await p
  .getByRole('button', { name: 'Download reviewed benchmark samples HTML', exact: true })
  .click();
const file = await download;
const path = join(out, 'benchmark-samples.html');
await file.saveAs(path);
const htmlPage = await b.newPage({ viewport: { width: 1100, height: 1000 } });
let network = 0;
htmlPage.on('request', (r) => {
  if (/^https?:/.test(r.url())) network++;
});
await htmlPage.goto('file://' + path);
await htmlPage.getByRole('heading', { name: 'Reviewed benchmark samples', exact: true }).waitFor();
if (
  !(await htmlPage.locator('body').innerText()).includes('2/4 (50.00%)') ||
  !(await htmlPage.locator('body').innerText()).includes('Denominators differ') ||
  (await htmlPage.locator('tbody tr').count()) !== 4 ||
  (await htmlPage.locator('tbody tr.error').count()) !== 2 ||
  network ||
  calls !== 1 ||
  (await htmlPage.locator('body').innerText()).includes('PRIVATE')
)
  throw Error('HTML rows/privacy/network');
await htmlPage.screenshot({ path: join(out, 'benchmark-html-outcomes.png') });
await p
  .getByRole('button', { name: 'Download reviewed benchmark samples HTML', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'benchmark-html-controls-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1000);
await p.screenshot({ path: join(out, 'benchmark-html-controls-light.png') });
await p.getByLabel('Benchmark report', { exact: true }).fill('{}');
await p
  .getByRole('button', { name: 'Download reviewed benchmark samples HTML', exact: true })
  .click();
await p
  .getByText('Error: Use a bounded benchmark report with at most1000 samples.', { exact: true })
  .waitFor();
if (calls !== 1) throw Error('Export traffic');
await b.close();
