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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/custom-auth');
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type', { exact: true }).click();
await p.getByRole('option', { name: 'API key (header)', exact: true }).click();
await p.getByLabel('API-key header name').fill('X-Custom-Credential');
await p.locator('.auth-fields input[type=password]').fill('fixture-custom-key');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!JSON.parse(await p.locator('.code-preview pre').innerText()).credentialPresent)
  throw Error('Custom auth header absent');
await p.screenshot({ path: join(output, 'custom-auth-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(200);
await p.screenshot({ path: join(output, 'custom-auth-light.png'), fullPage: true });
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Workspace saved locally'),
);
const text = fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8');
if (text.includes('fixture-custom-key') || !text.includes('X-Custom-Credential'))
  throw Error('Auth persistence wrong');
await p.getByLabel('API-key header name').fill('Host');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('error'),
);
await p.locator('.error-message').filter({ hasText: 'Invalid API-key header name' }).waitFor();
fs.writeFileSync(
  join(output, 'custom-auth-results.json'),
  JSON.stringify({
    headerSent: true,
    secretNotSaved: true,
    nameSaved: true,
    reservedHeaderRejected: true,
  }),
);
await b.close();
