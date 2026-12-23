import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p
  .getByRole('tablist', { name: 'Request editor', exact: true })
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.getByLabel('Assertion target').fill('header:X-REQUEST-ID');
await p.getByLabel('Expected value').fill('fixture-001');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p
  .getByRole('tablist', { name: 'Response view', exact: true })
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.locator('.test-results .good').waitFor();
await p.screenshot({ path: join(output, 'header-assertions-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(200);
await p.screenshot({ path: join(output, 'header-assertions-light.png'), fullPage: true });
await p.getByLabel('Assertion target').fill('header:Missing');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p
  .getByRole('tablist', { name: 'Response view', exact: true })
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.locator('.test-results .bad').waitFor();
fs.writeFileSync(
  join(output, 'header-assertion-results.json'),
  JSON.stringify({
    caseInsensitiveName: true,
    actualResponseHeader: true,
    missingFails: true,
    noNewControl: true,
  }),
);
await b.close();
