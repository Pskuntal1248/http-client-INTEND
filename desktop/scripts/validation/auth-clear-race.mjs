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
  .getByRole('tab', { name: 'Auth', exact: true })
  .click();
await p.getByLabel('Auth type', { exact: true }).click();
await p.getByRole('option', { name: 'Bearer token', exact: true }).click();
await p.locator('.auth-fields input[type=password]').fill('earlier-value');
let delayed = false;
await p.route('http://127.0.0.1:4319/command', async (route) => {
  const body = route.request().postDataJSON();
  if (
    body.command === 'set_secret' &&
    body.args.key === 'request:list:auth' &&
    body.args.value === ''
  ) {
    delayed = true;
    const response = await route.fetch();
    await new Promise((r) => setTimeout(r, 1000));
    await route.fulfill({ response });
  } else await route.continue();
});
await p.getByRole('button', { name: 'Clear authentication secret', exact: true }).click();
await p.waitForFunction(() => true);
while (!delayed) await p.waitForTimeout(10);
await p.getByLabel('Auth type', { exact: true }).click();
await p.getByRole('option', { name: 'API key (header)', exact: true }).click();
await p.getByLabel('API-key header name').fill('X-New-Header');
await p.locator('.auth-fields input[type=password]').fill('new-value');
await p.waitForTimeout(1200);
if (
  (await p.getByLabel('API-key header name').inputValue()) !== 'X-New-Header' ||
  (await p.locator('.auth-fields input[type=password]').inputValue()) !== 'new-value'
)
  throw Error('Late clear overwrote current auth');
await p.locator('.statusbar').filter({ hasText: 'not overwritten' }).waitFor();
fs.writeFileSync(
  join(output, 'auth-clear-race-results.json'),
  JSON.stringify({
    delayedReply: true,
    newAuthKindAndHeaderPreserved: true,
    newSecretPreserved: true,
  }),
);
await b.close();
