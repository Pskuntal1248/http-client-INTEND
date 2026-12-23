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
await p.getByLabel('Rate shaped load').check();
await p.getByLabel('Target requests per second').fill('25');
await p.getByLabel('Maximum duration seconds').fill('10');
await p.getByLabel('Benchmark samples').fill('25');
await p.getByLabel('Benchmark concurrency').fill('4');
await p.getByRole('button', { name: 'Review repeated traffic', exact: true }).click();
await p
  .getByText('Resolved destination: GET http://127.0.0.1:4320/projects', { exact: true })
  .waitFor();
await p
  .getByText('Captures and session cookies are refused in this mode.', { exact: false })
  .waitFor();
p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('Changed environment') : d.accept()));
await p.getByRole('button', { name: 'Environments', exact: true }).click();
await p.getByRole('button', { name: 'New environment', exact: true }).click();
const environmentDialog = p.getByRole('dialog', { name: 'New environment', exact: true });
await environmentDialog.getByLabel('Environment name').fill('Changed environment');
await environmentDialog.getByRole('button', { name: 'Create environment', exact: true }).click();
if (await p.getByRole('button', { name: 'Run reviewed benchmark', exact: true }).count())
  throw Error('Review retained after environment change');
await p.locator('.env-item').filter({ hasText: 'Local fixture' }).click();
await p.getByRole('button', { name: 'Collections', exact: true }).click();
await p.locator('.request-options').getByRole('tab', { name: 'Benchmark', exact: true }).click();
await p.getByLabel('Rate shaped load').check();
await p.getByLabel('Target requests per second').fill('25');
await p.getByLabel('Maximum duration seconds').fill('10');
await p.getByLabel('Benchmark samples').fill('25');
await p.getByLabel('Benchmark concurrency').fill('4');
await p.getByRole('button', { name: 'Review repeated traffic', exact: true }).click();
await p
  .getByText('Resolved destination: GET http://127.0.0.1:4320/projects', { exact: true })
  .waitFor();
await p.getByLabel('Approve benchmark traffic').check();
await p.getByLabel('Target requests per second').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'rate-review-dark.png') });
await p.getByLabel('Approve benchmark traffic').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'rate-approval-dark.png') });
await p.getByRole('button', { name: 'Run reviewed benchmark', exact: true }).click();
await p.getByLabel('Benchmark report').waitFor();
const report = JSON.parse(await p.getByLabel('Benchmark report').inputValue());
if (
  report.scheduledSlots !== 25 ||
  report.completedSamples + report.droppedSlots !== 25 ||
  report.targetRps !== 25 ||
  report.kind !== 'bounded-rate-shaped-benchmark-v1' ||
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
await p.screenshot({ path: join(out, 'rate-shaped-benchmark-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(350);
await p
  .getByRole('button', { name: 'Download reviewed benchmark report', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'rate-shaped-benchmark-light.png') });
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
