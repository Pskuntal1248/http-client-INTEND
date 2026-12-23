import { chromium } from 'playwright-core';
import fs from 'node:fs';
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
await p.locator('.request-options').getByRole('tab', { name: 'Benchmark', exact: true }).click();
await p.getByLabel('Benchmark warmup attempts').fill('2');
await p.getByLabel('Benchmark samples').fill('3');
await p.getByRole('button', { name: 'Review repeated traffic', exact: true }).click();
await p.getByLabel('Approve benchmark traffic').waitFor();
const panel = p.locator('.benchmark-panel');
if (
  !(await panel.textContent()).includes(
    '2 sequential warmup attempts excluded from metrics,then 3 scheduled',
  )
)
  throw Error('Warmup traffic hidden');
await p.getByLabel('Approve benchmark traffic').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'warmup-review-dark.png') });
if (calls) throw Error('Review sent');
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'warmup-review-light.png') });
await p.getByLabel('Approve benchmark traffic').check();
await p.getByRole('button', { name: 'Run reviewed benchmark', exact: true }).click();
await p.getByLabel('Benchmark report', { exact: true }).waitFor();
const report = JSON.parse(await p.getByLabel('Benchmark report', { exact: true }).inputValue());
if (
  report.warmupCompleted !== 2 ||
  report.warmupRequested !== 2 ||
  report.warmupFailures !== 0 ||
  report.samples.length !== 3 ||
  report.startedAttempts !== 3 ||
  calls !== 1
)
  throw Error('Warmup mixed with measurements');
await p.getByLabel('Benchmark report', { exact: true }).scrollIntoViewIfNeeded();
await p.getByLabel('Benchmark report', { exact: true }).evaluate((e) => {
  e.scrollTop = e.scrollHeight;
});
await p.screenshot({ path: join(out, 'warmup-result-light.png') });
await p.getByLabel('Benchmark warmup attempts').fill('0');
if (await p.getByLabel('Benchmark report', { exact: true }).count())
  throw Error('Report retained after configuration change');
fs.writeFileSync(
  join(out, 'warmup-results.json'),
  JSON.stringify({
    explicitExtraTraffic: true,
    warmupSeparate: true,
    noReviewTraffic: true,
    changedSettingsClear: true,
  }),
);
await b.close();
