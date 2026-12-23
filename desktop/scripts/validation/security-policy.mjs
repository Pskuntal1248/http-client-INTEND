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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/policy-fixture');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-metrics')?.textContent.includes('complete'),
);
await p.locator('.request-options').getByRole('tab', { name: 'Security', exact: true }).click();
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let i = 0; i < 15; i++) await p.keyboard.press('ArrowDown');
await p.getByText('COOKIE_HOST_PREFIX', { exact: false }).waitFor();
if (
  !(await p.locator('.passive-security').textContent()).includes(
    'HTML_FRAME_RESTRICTION_UNOBSERVED',
  ) ||
  sends !== 1
)
  throw Error('Policy hints missing/traffic');
await p
  .locator('.passive-security')
  .screenshot({ path: join(out, 'security-policy-panel-dark.png') });
await p.screenshot({ path: join(out, 'security-policy-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p
  .locator('.passive-security')
  .screenshot({ path: join(out, 'security-policy-panel-light.png') });
await p.getByText('HTML_FRAME_RESTRICTION_UNOBSERVED', { exact: false }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'security-policy-findings-light.png') });
await p.getByRole('button', { name: 'Review passive security report', exact: true }).click();
const text = await p.locator('.modal textarea').inputValue(),
  report = JSON.parse(text);
if (
  text.includes('PRIVATE_POLICY_FIXTURE') ||
  report.policyCoverage.state !== 'checked' ||
  !report.policyCoverage.htmlObserved ||
  !report.findings.some((f) => f.code === 'COOKIE_NONE_WITHOUT_SECURE') ||
  sends !== 1
)
  throw Error('Report leak/coverage/traffic');
await p.screenshot({ path: join(out, 'security-policy-report-light.png') });
fs.writeFileSync(
  join(out, 'security-policy-results.json'),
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
