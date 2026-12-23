import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1050 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/bearer-auth');
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type', { exact: true }).click();
await p.getByRole('option', { name: 'Bearer token', exact: true }).click();
const secret = p.locator('.auth-fields input[type=password]');
await secret.fill('fixture-imported-token');
await p.getByText('OS keychain (explicit)', { exact: true }).click();
await p.getByRole('button', { name: 'Save auth to OS keychain', exact: true }).click();
await p
  .getByText('Authentication credential saved to OS keychain. Nothing sent.', { exact: true })
  .waitFor();
await p.getByRole('button', { name: 'Clear authentication secret', exact: true }).click();
await p.getByRole('button', { name: 'Load auth from OS keychain', exact: true }).click();
await p
  .getByText('Authentication credential loaded into Java session only.', { exact: false })
  .waitFor();
if ((await secret.inputValue()) !== '') throw Error('Secret exposed to input');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!JSON.parse(await p.locator('.code-preview pre').innerText()).credentialPresent)
  throw Error('Loaded credential not used on wire');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Workspace saved locally'),
);
if (
  fs
    .readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8')
    .includes('fixture-imported-token')
)
  throw Error('Keychain secret in ordinary save');
await p
  .getByText('Authentication credential loaded into Java session only.', { exact: false })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(output, 'keychain-auth-dark.png'), fullPage: true });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document
    .querySelector('.statusbar')
    ?.textContent?.includes('Keychain-loaded credential is bound'),
);
await p.getByRole('button', { name: 'Load auth from OS keychain', exact: true }).click();
await p.getByText('OS-keychain operation did not complete.', { exact: false }).waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/bearer-auth');
await p.getByRole('button', { name: 'Delete stored keychain auth', exact: true }).click();
await p.getByText('Stored keychain credential deleted.', { exact: false }).waitFor();
await p.getByRole('button', { name: 'Clear authentication secret', exact: true }).click();
await p.getByRole('button', { name: 'Load auth from OS keychain', exact: true }).click();
await p.getByText('OS-keychain operation did not complete.', { exact: false }).waitFor();
await p.getByLabel('Switch to light theme').click();
await p
  .getByText('OS-keychain operation did not complete.', { exact: false })
  .scrollIntoViewIfNeeded();
await p.waitForTimeout(500);
await p.screenshot({ path: join(output, 'keychain-auth-light.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'keychain-auth-results.json'),
  JSON.stringify({
    actualOsSaveClearLoad: true,
    wireBearer: true,
    noSecretReadback: true,
    ordinarySaveExcludes: true,
    destinationMismatchReject: true,
    deleteMissingReject: true,
    fixtureOnly: true,
  }),
);
await b.close();
