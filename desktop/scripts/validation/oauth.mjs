import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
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
await p.getByLabel('OAuth token endpoint').fill('http://127.0.0.1:4320/token');
await p.getByLabel('OAuth client ID').fill('fixture-client');
await p.getByLabel('OAuth scope').fill('read');
await p.getByLabel('OAuth client secret').fill('fixture-client-secret');
await p.getByRole('button', { name: 'Get token explicitly', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Bearer token saved'),
);
await p.locator('.request-editor').evaluate((el) => (el.scrollTop = 0));
await p.screenshot({ path: join(output, 'oauth-client-credentials.png'), fullPage: true });
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!(await p.locator('.response-heading').innerText()).includes('200'))
  throw Error('OAuth token send failed');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(200);
const saved = fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8');
if (saved.includes('fixture-client-secret') || saved.includes('fixture-oauth-bearer'))
  throw Error('OAuth secrets persisted');
fs.writeFileSync(
  join(output, 'oauth-results.json'),
  JSON.stringify({
    explicitClientCredentials: true,
    sessionBearer: true,
    javaExchange: true,
    noSecretsSaved: true,
    noRealProvider: true,
  }),
);
await b.close();
