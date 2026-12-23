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
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByLabel('Runner scope').selectOption('selected');
await p.getByLabel('Run Project API / List projects', { exact: true }).check();
await p.getByLabel('Run Other folder / Create a project', { exact: true }).check();
await p.getByText('Previous-result conditions (session only)', { exact: true }).click();
await p.getByLabel('Runner condition create').selectOption('previous-passed');
await p.getByLabel('Runner repeat count').fill('2');
await p.getByLabel('Runner delay', { exact: true }).fill('100');
await p.getByText('Saved conditional plan', { exact: true }).click();
await p.getByRole('button', { name: 'Review current plan for save', exact: true }).click();
const plan = JSON.parse(await p.getByLabel('Runner plan review').inputValue());
if (
  plan.steps.map((s) => s.requestId).join(',') !== 'list,create' ||
  plan.steps[1].condition !== 'previous-passed' ||
  plan.repeats !== 2
)
  throw Error('Planwrong');
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Save reviewed conditional plan', exact: true }).click();
await p.waitForTimeout(300);
const saved = fs.readFileSync(join(out, 'data/runner-plan.json'), 'utf8');
if (saved.includes('BASE_URL') || saved.includes('http') || sends)
  throw Error('Privatecontents/send');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByText('Saved conditional plan', { exact: true }).click();
await p.getByRole('button', { name: 'Load saved plan into review', exact: true }).click();
await p.getByLabel('Runner plan review').waitFor();
if (
  (await p.getByLabel('Runner scope').inputValue()) !== 'collection' ||
  (await p.getByLabel('Runner repeat count').inputValue()) !== '1' ||
  sends
)
  throw Error('Loadautoapplied');
await p.getByLabel('Runner plan review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'runner-plan-review.png') });
await p.getByRole('button', { name: 'Apply reviewed plan settings', exact: true }).click();
if (
  (await p.getByLabel('Runner scope').inputValue()) !== 'selected' ||
  (await p.getByLabel('Runner repeat count').inputValue()) !== '2' ||
  (await p.getByLabel('Runner delay', { exact: true }).inputValue()) !== '100' ||
  sends
)
  throw Error('Applywrong');
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p
  .getByRole('dialog', { name: 'Review collection run' })
  .getByRole('button', { name: 'Cancel', exact: true })
  .click();
if (sends) throw Error('Declinesent');
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.waitForFunction(() =>
  document
    .querySelector('.runner-log')
    ?.textContent.includes('Repeat 2 / Row 1 / Create a project: complete'),
);
if (sends !== 4) throw Error('Runwrong');
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Delete saved conditional plan', exact: true }).click();
await p.waitForTimeout(200);
if (fs.existsSync(join(out, 'data/runner-plan.json'))) throw Error('Deletefailed');
await p.screenshot({ path: join(out, 'runner-plan-applied.png') });
await b.close();
