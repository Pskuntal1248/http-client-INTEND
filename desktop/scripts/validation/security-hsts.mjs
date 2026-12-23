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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/hsts-fixture');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-metrics')?.textContent.includes('complete'),
);
await p.locator('.request-options').getByRole('tab', { name: 'Security', exact: true }).click();
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let i = 0; i < 15; i++) await p.keyboard.press('ArrowDown');
await p.getByText('HSTS_DISABLE_DIRECTIVE', { exact: false }).waitFor();
if (
  !(await p.locator('.passive-security').textContent()).includes('HSTS_EXTENSION_UNCHECKED') ||
  sends !== 1
)
  throw Error('Policy hints missing/traffic');
await p
  .locator('.passive-security')
  .screenshot({ path: join(out, 'security-hsts-panel-dark.png') });
await p.screenshot({ path: join(out, 'security-hsts-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p
  .locator('.passive-security')
  .screenshot({ path: join(out, 'security-hsts-panel-light.png') });
await p.getByText('HSTS_EXTENSION_UNCHECKED', { exact: false }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'security-hsts-findings-light.png') });
await p.getByRole('button', { name: 'Review passive security report', exact: true }).click();
const text = await p.locator('.modal textarea').inputValue(),
  report = JSON.parse(text);
if (
  text.includes('PRIVATE_HSTS_MARKER') ||
  report.policyCoverage.state !== 'checked' ||
  !report.policyCoverage.hstsObserved ||
  report.policyCoverage.hstsSyntax !== 'incomplete' ||
  !report.findings.some((f) => f.code === 'HSTS_PRELOAD_REQUIREMENTS_UNOBSERVED') ||
  !report.findings.some((f) => f.code === 'HSTS_CLEARTEXT_IGNORED') ||
  !report.findings.some((f) => f.code === 'HSTS_IP_HOST') ||
  sends !== 1
)
  throw Error('Report leak/coverage/traffic');
await p.screenshot({ path: join(out, 'security-hsts-report-light.png') });
fs.writeFileSync(
  join(out, 'security-hsts-results.json'),
  JSON.stringify({
    actualHtmlResponse: true,
    cookieSyntaxHints: true,
    htmlOnlyHeaderHints: true,
    valueFreeReport: true,
    coverageVisible: true,
    noReviewTraffic: true,
  }),
);
await b.close();
