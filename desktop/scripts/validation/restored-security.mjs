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
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON()?.command === 'start_request') sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p
  .getByLabel('Request URL')
  .fill('http://127.0.0.1:4320/projects?token=private-fixture-value');
await p.locator('.request-options').getByRole('tab', { name: 'Security', exact: true }).click();
await p.getByText('WARNING · QUERY_SECRET_NAME', { exact: true }).waitFor();
if (sends) throw Error('Passive review sent');
await p.screenshot({ path: join(out, 'passive-security.png') });
await p.getByRole('button', { name: 'Review passive security report', exact: true }).click();
const text = await p.getByLabel('Review JSON').inputValue();
if (text.includes('private-fixture-value') || JSON.parse(text).responseChecked !== false)
  throw Error('Report privacy/state');
const [d] = await Promise.all([
  p.waitForEvent('download'),
  p.getByRole('button', { name: 'Download reviewed report', exact: true }).click(),
]);
await d.saveAs(join(out, 'passive-report.json'));
if (sends) throw Error('Report sent');
fs.writeFileSync(
  join(out, 'security-results.json'),
  JSON.stringify({ passiveZeroSends: true, secretValuesOmitted: true, reviewDownload: true }),
);
await b.close();
