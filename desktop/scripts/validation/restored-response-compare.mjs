import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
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
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/special-keys');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('a]b'),
);
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.getByText('Compare retained responses', { exact: true }).click();
const options = await p
  .getByLabel('Before response run')
  .locator('option')
  .evaluateAll((es) => es.map((e) => e.value).filter(Boolean));
if (options.length !== 2) throw Error('Missinghistory');
await p.getByLabel('Before response run').selectOption(options[1]);
await p.getByLabel('After response run').selectOption(options[0]);
await p.getByRole('button', { name: 'Compare exact runs offline', exact: true }).click();
await p.getByLabel('Retained response comparison').waitFor();
const r = JSON.parse(await p.getByLabel('Retained response comparison').inputValue());
if (
  r.beforeId !== options[1] ||
  r.afterId !== options[0] ||
  r.bodyTextEqual ||
  r.changes.length < 2 ||
  JSON.stringify(r).includes('INTEND Workspace') ||
  sends !== 2
)
  throw Error('Comparisonbad/privacy/extraSend');
await p.getByLabel('Retained response comparison').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'response-compare.png') });
const [d] = await Promise.all([
  p.waitForEvent('download'),
  p.getByRole('button', { name: 'Download reviewed response comparison', exact: true }).click(),
]);
await d.saveAs(join(out, 'response-comparison.json'));
await b.close();
