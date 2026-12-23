import { chromium } from 'playwright-core';
import fs from 'node:fs';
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
let sent = [];
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request'))
    sent.push(JSON.parse(r.postData()));
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByLabel('Runner scope').selectOption('selected');
await p.getByLabel('Run Other folder / Create a project', { exact: true }).check();
await p.getByLabel('Run Project API / List projects', { exact: true }).check();
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Save selection locally', exact: true }).click();
await p.waitForTimeout(300);
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByLabel('Runner scope').selectOption('selected');
await p.getByRole('button', { name: 'Load saved selection', exact: true }).click();
await p.waitForFunction(
  () => document.querySelector('[aria-label="Run Other folder / Create a project"]')?.checked,
);
if (
  !(await p.getByLabel('Run Project API / List projects', { exact: true }).isChecked()) ||
  sent.length
)
  throw Error('Load selection differs or sends');
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
const review = p.getByRole('dialog', { name: 'Review collection run' });
const confirm = await review.getByText(/Maximum sends:/).innerText();
await review.getByRole('button', { name: 'Cancel', exact: true }).click();
if (sent.length || !confirm.includes('1. Other folder') || !confirm.includes('2. Project API'))
  throw Error('Decline/order broken');
await p.screenshot({ path: join(out, 'saved-selection.png') });
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.getByRole('button', { name: 'Review run report', exact: true }).waitFor();
await p.waitForFunction(() =>
  document.querySelector('.runner-log')?.textContent.includes('List projects: complete'),
);
if (sent.length !== 2) throw Error('Expected2explicit sends');
const payloads = sent.map((s) => s.args?.request || s.request || s.payload?.request);
if (payloads.map((r) => r.id).join(',') !== 'create,list')
  throw Error('Execution order differs from review');
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
await p.screenshot({ path: join(out, 'saved-report.png') });
fs.writeFileSync(
  join(out, 'results.json'),
  JSON.stringify({
    declineZeroSend: true,
    explicitOrderedCrossFolderRun: true,
    sends: sent.length,
  }),
);
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Delete saved selection', exact: true }).click();
await p.waitForTimeout(200);
await p.getByRole('button', { name: 'Clear request selection', exact: true }).click();
await p.getByRole('button', { name: 'Load saved selection', exact: true }).click();
await p.waitForTimeout(200);
if (await p.getByLabel('Run Project API / List projects', { exact: true }).isChecked())
  throw Error('Deleted selection loaded');
await b.close();
