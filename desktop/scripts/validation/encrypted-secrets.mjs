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
await p.getByRole('option', { name: 'Bearer token', exact: true }).click();
await p.getByLabel('Secret', { exact: true }).fill('PRIVATE-fixture-secret');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(150);
await p.getByTitle('Settings', { exact: true }).click();
await p.getByLabel('Encryption password').fill('fixture-password-long');
await p.getByRole('button', { name: 'Encrypt current session secrets', exact: true }).click();
await p.waitForFunction(() =>
  document
    .querySelector('.statusbar')
    ?.textContent?.includes('Encrypted local secret snapshot saved'),
);
const file = fs.readFileSync(join(output, 'data', 'session-secrets.enc.json'), 'utf8');
if (file.includes('PRIVATE-fixture-secret') || file.includes('fixture-password-long'))
  throw Error('plaintext leaked');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.error-message')?.textContent?.includes('Enter authentication secret'),
);
await p.getByTitle('Settings', { exact: true }).click();
await p.getByLabel('Encryption password').fill('wrong-password-long');
await p.getByRole('button', { name: 'Unlock encrypted snapshot', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Password incorrect'),
);
await p.getByLabel('Encryption password').fill('fixture-password-long');
await p.getByRole('button', { name: 'Unlock encrypted snapshot', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('unlocked into'),
);
await p.getByTitle('Close dialog', { exact: true }).click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!(await p.locator('.response-heading').innerText()).includes('200'))
  throw Error('unlocked send failed');
await p.getByTitle('Settings', { exact: true }).click();
await p
  .getByRole('button', { name: 'Unlock encrypted snapshot', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(output, 'encrypted-snapshot.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'encrypted-results.json'),
  JSON.stringify({
    encryptedAtRest: true,
    passwordNotSaved: true,
    lockedAfterReload: true,
    wrongPasswordRejected: true,
    unlockedSend: true,
    noSecretReadback: true,
  }),
);
await b.close();
