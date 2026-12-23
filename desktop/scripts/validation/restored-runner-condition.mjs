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
const sent = [];
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request'))
    sent.push(JSON.parse(r.postData()));
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByLabel('Runner scope').selectOption('selected');
await p.getByLabel('Run Project API / List projects', { exact: true }).check();
await p.getByLabel('Run Other folder / Create a project', { exact: true }).check();
await p.getByText('Previous-result conditions (session only)', { exact: true }).click();
await p.getByLabel('Runner condition list').selectOption('previous-passed');
await p.getByLabel('Runner condition create').selectOption('previous-failed');
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
const review = p.getByRole('dialog', { name: 'Review collection run' });
const confirm = await review.getByText(/Maximum sends:/).innerText();
await review.getByRole('button', { name: 'Cancel', exact: true }).click();
if (sent.length || !confirm.includes('previous-passed') || !confirm.includes('previous-failed'))
  throw Error('Reviewwrong/declinesent');
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.getByRole('button', { name: 'Review run report', exact: true }).waitFor();
if (sent.length) throw Error('Absentprevioussent');
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
let report = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (report.summary.completed !== 0 || report.summary.skipped !== 2 || report.summary.failed !== 0)
  throw Error('Skipreportwrong');
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
await p.getByLabel('Runner condition list').selectOption('always');
await p.getByLabel('Runner condition create').selectOption('previous-passed');
await p.getByLabel('Runner repeat count').fill('2');
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.waitForFunction(() =>
  document
    .querySelector('.runner-log')
    ?.textContent.includes('Repeat 2 / Row 1 / Create a project: complete'),
);
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
report = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  sent.length !== 4 ||
  report.summary.skipped !== 0 ||
  report.summary.completed !== 4 ||
  !report.requests.every((r) => r.runId)
)
  throw Error('Passedbranchwrong');
await p.screenshot({ path: join(out, 'runner-condition-report.png') });
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
await p.getByLabel('Runner condition create').selectOption('previous-failed');
await p.getByLabel('Runner repeat count').fill('1');
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.runner-log')?.textContent.includes('Create a project: skipped'),
);
if (sent.length !== 5) throw Error('Failedconditionignored');
await p.getByLabel('Runner condition create').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'runner-condition-settings.png') });
await p.getByRole('button', { name: 'Collections', exact: true }).click();
await p.getByText('List projects', { exact: true }).first().click();
await p
  .locator('.request-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.getByLabel('Expected value').first().fill('201');
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByLabel('Stop on HTTP, network or assertion failure').uncheck();
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.runner-log')?.textContent.includes('Create a project: complete'),
);
if (sent.length !== 7) throw Error('Failurebranchdidnotrun');
await p.getByRole('button', { name: 'Review run report', exact: true }).click();
report = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (report.summary.failed !== 1 || report.summary.completed !== 2 || report.summary.skipped)
  throw Error('Failurereportwrong');
await b.close();
