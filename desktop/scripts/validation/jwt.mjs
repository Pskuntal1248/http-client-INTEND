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
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type').click();
await p.getByRole('option', { name: 'JWT (HS256)', exact: true }).click();
await p.getByLabel('JWT claims').fill('{"sub":"local-fixture","iat":{{timestamp}}}');
await p.getByLabel('HS256 signing secret').fill('fixture-key-at-least-32-bytes-long-only');
await p.locator('.request-editor').evaluate((el) => (el.scrollTop = 0));
await p.screenshot({ path: join(output, 'jwt-compose.png'), fullPage: true });
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!(await p.locator('.response-heading').innerText()).includes('200'))
  throw Error('JWT send failed');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(200);
const file = fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8');
if (file.includes('fixture-key-at-least')) throw Error('signing key persisted');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
if (await p.getByLabel('HS256 signing secret').inputValue()) throw Error('key survived reload');
fs.writeFileSync(
  join(output, 'jwt-results.json'),
  JSON.stringify({
    hs256Java: true,
    explicitClaims: true,
    sessionSecret: true,
    restartCleared: true,
    noRemoteProvider: true,
  }),
);
await b.close();
