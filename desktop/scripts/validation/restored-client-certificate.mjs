import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1400 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').fill('https://127.0.0.1:4324/');
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByText('Origin-bound TLS client certificate (session)', { exact: true }).click();
await p.getByLabel('TLS client PKCS12 file').setInputFiles(join(out, 'fixture.p12'));
await p.getByLabel('TLS client PKCS12 password').fill('fixture-password');
await p.getByRole('button', { name: 'Review session client identity', exact: true }).click();
await p.getByLabel('TLS client identity review').waitFor();
if (fs.existsSync(join(out, 'tls-client-seen.txt'))) throw Error('Reviewexecuted');
await p.getByLabel('TLS client identity review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'client-cert-review.png') });
await p.getByRole('button', { name: 'Decline session identity', exact: true }).click();
if (fs.existsSync(join(out, 'tls-client-seen.txt'))) throw Error('Declineexecuted');
await p.getByLabel('TLS client PKCS12 password').fill('fixture-password');
await p.getByRole('button', { name: 'Review session client identity', exact: true }).click();
await p.getByLabel('TLS client identity review').waitFor();
await p.getByRole('button', { name: 'Install reviewed session identity', exact: true }).click();
await p.getByLabel('Use TLS client certificate').check();
await p.keyboard.press('Control+s');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(2000);
if (fs.readFileSync(join(out, 'tls-client-seen.txt'), 'utf8') !== 'true')
  throw Error('Clientidentitynotonwire');
await p.screenshot({ path: join(out, 'client-cert-result.png') });
const workspace = fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8');
if (
  !workspace.includes('useClientCertificate') ||
  workspace.includes('fixture-password') ||
  workspace.includes('MII')
)
  throw Error('Saveinvalid');
await p.getByRole('button', { name: 'Remove session identity', exact: true }).click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(1000);
if (!(await p.locator('body').innerText()).includes('No matching session client certificate'))
  throw Error('Missingidentitynotrefused');
await b.close();
