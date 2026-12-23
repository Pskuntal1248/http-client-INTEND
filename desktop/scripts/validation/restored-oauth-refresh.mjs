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
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type').click();
await p.getByRole('option', { name: 'OAuth 2.0 client credentials', exact: true }).click();
await p.getByLabel('OAuth token endpoint').fill('http://127.0.0.1:4320/oauth-token');
await p.getByLabel('OAuth client ID').fill('fixture-client');
await p.getByLabel('OAuth client secret').fill('fixture-only-secret');
await p.getByRole('button', { name: 'Get token explicitly', exact: true }).click();
await p.getByRole('button', { name: 'Refresh token explicitly', exact: true }).waitFor();
await p.getByRole('button', { name: 'Refresh token explicitly', exact: true }).click();
await p.waitForTimeout(400);
if (!(await p.locator('.statusbar').innerText()).includes('Bearer token saved'))
  throw Error('Refresh failed');
await p
  .getByRole('button', { name: 'Refresh token explicitly', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'oauth-refresh.png') });
await p.keyboard.press('Control+s');
const saved = fs.readFileSync(join(out, 'data', 'workspace-v3.json'), 'utf8');
if (
  saved.includes('fixture-refresh') ||
  saved.includes('fixture-access') ||
  saved.includes('fixture-only-secret')
)
  throw Error('OAuth secret persisted');
fs.writeFileSync(
  join(out, 'oauth-refresh-results.json'),
  JSON.stringify({ explicitAcquireAndRefresh: true, secretExcluded: true }),
);
await b.close();
