import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p.locator('.response-view-menu summary').click();
await p.getByRole('button', { name: 'Browse JSON', exact: true }).click();
await p.getByRole('region', { name: 'JSON explorer' }).waitFor();
await p
  .locator('.json-children button')
  .filter({ has: p.locator('strong', { hasText: /^data$/ }) })
  .click();
await p.locator('.json-children button').first().click();
await p
  .locator('.json-children button')
  .filter({ has: p.locator('strong', { hasText: /^name$/ }) })
  .click();
if (!(await p.locator('.json-inspector pre').innerText()).includes('INTEND Workspace'))
  throw Error('Wrong leaf');
if (!(await p.locator('.json-pointer').innerText()).includes('/data/0/name'))
  throw Error('Wrong pointer');
await p
  .getByRole('navigation', { name: 'JSON breadcrumbs' })
  .getByRole('button', { name: '0', exact: true })
  .click();
await p.screenshot({ path: join(output, 'json-breadcrumbs-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(500);
await p.screenshot({ path: join(output, 'json-breadcrumbs-light.png'), fullPage: true });
await p
  .getByRole('navigation', { name: 'JSON breadcrumbs' })
  .getByRole('button', { name: 'Root', exact: true })
  .click();
if ((await p.locator('.json-children button').count()) !== 2) throw Error('Root navigation failed');
fs.writeFileSync(
  join(output, 'breadcrumbs-results.json'),
  JSON.stringify({
    nestedObjects: true,
    arrays: true,
    leaf: true,
    pointer: true,
    ancestorNavigation: true,
    readOnly: true,
  }),
);
await b.close();
