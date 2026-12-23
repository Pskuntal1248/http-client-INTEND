import { chromium } from 'playwright-core';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
p.on('dialog', (d) => d.accept());
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Account', exact: true })
  .click();
const panel = p.getByRole('region', { name: 'Optional account' });
await panel.getByRole('button', { name: 'Prepare Google sign-in', exact: true }).click();
await p.getByText('Inspect exact authorization URL', { exact: true }).waitFor();
await p.screenshot({ path: join(out, 'account-identity-summary-dark.png') });
await p.getByText('Inspect exact authorization URL', { exact: true }).click();
let url = await p.getByLabel('Sign-in authorization URL').inputValue();
if (
  !url.startsWith('http://127.0.0.1:4331/authorize?') ||
  !url.includes('code_challenge_method=S256') ||
  !url.includes('scope=openid+profile')
)
  throw Error('Wrong consent');
let traffic = await (await fetch('http://127.0.0.1:4331/traffic')).json();
if (traffic.traffic.length) throw Error('Automatic authorization');
await p.getByRole('button', { name: 'Check completed sign-in', exact: true }).click();
await p.getByText('Consent is not complete. Nothing else was sent.', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Cancel sign-in', exact: true }).click();
await p.getByRole('button', { name: 'Prepare Google sign-in', exact: true }).click();
await p.getByText('Inspect exact authorization URL', { exact: true }).click();
url = await p.getByLabel('Sign-in authorization URL').inputValue();
await p.screenshot({ path: join(out, 'account-consent-dark.png') });
const response = await fetch(url);
if (!response.ok) throw Error('Fixture callback failed ' + (await response.text()));
await p.getByRole('button', { name: 'Check completed sign-in', exact: true }).click();
await p.getByText(/Signed in: Fixture Google/).waitFor();
await p.getByRole('button', { name: 'Check account session', exact: true }).click();
await p
  .getByText('Account session checked. No local workspace data was uploaded.', { exact: true })
  .waitFor();
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.screenshot({ path: join(out, 'account-session-light.png') });
await p.getByRole('button', { name: 'Sign out', exact: true }).click();
await p.getByRole('button', { name: 'Prepare GitHub sign-in', exact: true }).click();
await p.getByText('Inspect exact authorization URL', { exact: true }).click();
url = await p.getByLabel('Sign-in authorization URL').inputValue();
if (!url.includes('scope=read%3Auser') || url.includes('repo'))
  throw Error('Repo permissions in sign-in');
await fetch(url);
await p.getByRole('button', { name: 'Check completed sign-in', exact: true }).click();
await p.getByText(/Signed in: Fixture GitHub/).waitFor();
await p.getByRole('button', { name: 'Sign out', exact: true }).click();
traffic = await (await fetch('http://127.0.0.1:4331/traffic')).json();
if (traffic.traffic.length !== 2) throw Error('Unexpected exchanges');
const stored = readFileSync(join(out, 'data/workspace-v3.json'), 'utf8');
if (/fixture-not-real|sessionToken|Fixture Google|Fixture GitHub/.test(stored))
  throw Error('Account data in workspace');
await p.getByRole('button', { name: 'Close dialog', exact: true }).click();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/projects');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.locator('.bug-report').waitFor();
await p.screenshot({ path: join(out, 'account-signedout-local-request-light.png') });
await b.close();
console.log(
  'PASS optional account Google/GitHub identity,PKCE,state,cancel/no auto auth,memory session,logout,local request after signout;no real provider',
);
