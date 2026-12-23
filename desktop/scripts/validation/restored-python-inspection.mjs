import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1400 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0,
  model = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command')) {
    const name = r.postDataJSON().command;
    if (name === 'start_request') sends++;
    if (name === 'ask_agent' || name === 'ai_workbench_send') model++;
  }
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.locator('.response-view').filter({ hasText: 'INTEND Workspace' }).waitFor();
await p.getByLabel('Toggle Assistant', { exact: true }).click();
await p.getByText('Local Python API inspection', { exact: true }).click();
await p.getByRole('button', { name: 'Inspect API locally with Python', exact: true }).click();
await p.getByLabel('Local Python API report').waitFor();
const report = JSON.parse(await p.getByLabel('Local Python API report').inputValue());
if (
  report.engine !== 'python-local-api-inspection-v1' ||
  !report.observed.json ||
  !report.observed.paths.some((x) => x.pointer === '/data/0/id') ||
  report.modelCalls ||
  report.requestsSent ||
  sends !== 1 ||
  model
)
  throw Error('Inspectionbad');
const text = JSON.stringify(report);
if (text.includes('prj_001') || text.includes('INTEND Workspace')) throw Error('Valuesleaked');
await p.getByLabel('Local Python API report').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'python-api-inspection.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed-not-sent');
if (await p.getByLabel('Local Python API report').count()) throw Error('Stalereport');
await p.getByRole('button', { name: 'Inspect API locally with Python', exact: true }).click();
await p.getByLabel('Local Python API report').waitFor();
const stale = JSON.parse(await p.getByLabel('Local Python API report').inputValue());
if (stale.observed !== null || sends !== 1 || model) throw Error('Staleresponseincluded');
await b.close();
