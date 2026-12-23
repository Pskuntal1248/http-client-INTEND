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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/security-content');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('Request body', { exact: true }).fill('{"api_key":"PRIVATE_REQUEST_FIXTURE"}');
await p.getByRole('button', { name: 'Open Security panel', exact: true }).click();
await p.getByText('REQUEST_CREDENTIAL_FIELD', { exact: false }).waitFor();
if (sends) throw Error('Passive review sent');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.passive-security')?.textContent.includes('RESPONSE_SENSITIVE_FIELD'),
);
const section = p.locator('.passive-security');
if ((await section.textContent()).includes('PRIVATE_')) throw Error('Private finding value');
await section.evaluate((e) => (e.parentElement.scrollTop = 0));
await p.screenshot({ path: join(out, 'security-content-dark.png') });
await section
  .getByRole('button', { name: 'Review passive security report', exact: true })
  .scrollIntoViewIfNeeded();
await p.getByRole('button', { name: 'Review passive security report', exact: true }).click();
const report = await p.getByLabel('Review JSON', { exact: true }).inputValue();
if (report !== null && report.includes('PRIVATE_')) throw Error('Raw private report');
if (
  !report.includes('passive-security-v3') ||
  (await p.getByRole('button', { name: 'Download reviewed HTML report', exact: true }).count())
)
  throw Error('Wrong passive report');
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await section.evaluate((e) => (e.parentElement.scrollTop = 0));
await p.screenshot({ path: join(out, 'security-content-light.png') });
const color = await section
  .locator('.security-finding p')
  .first()
  .evaluate((e) => getComputedStyle(e).color);
if (
  color
    .match(/\d+/g)
    ?.slice(0, 3)
    .some((c) => Number(c) > 90)
)
  throw Error('Light finding contrast ' + color);
await section
  .getByRole('button', { name: 'Review passive security report', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'security-content-findings-light.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed');
await p
  .getByText('No matching completed response. Request-only checks.', { exact: true })
  .waitFor();
if ((await section.textContent()).includes('RESPONSE_SENSITIVE_FIELD') || sends !== 1)
  throw Error('Stale response or implicit request');
fs.writeFileSync(
  join(out, 'security-content-results.json'),
  JSON.stringify({
    matchingResponse: true,
    valueFree: true,
    staleResponseExcluded: true,
    noImplicitSend: true,
    darkLight: true,
  }),
);
await b.close();
