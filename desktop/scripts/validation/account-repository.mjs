import { chromium } from 'playwright-core';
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
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Account', exact: true })
  .click();
await p.getByRole('button', { name: 'Prepare GitHub sign-in', exact: true }).click();
await p.getByText('Inspect exact authorization URL', { exact: true }).click();
await fetch(await p.getByLabel('Sign-in authorization URL').inputValue());
await p.getByRole('button', { name: 'Check completed sign-in', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Account views' })
  .getByRole('button', { name: 'Repositories', exact: true })
  .click();
await p.getByLabel('Connected repository owner').fill('fixture');
await p.getByLabel('Connected repository name').fill('repo');
await p.getByRole('button', { name: 'Review read-only source connection', exact: true }).click();
await p.getByText('Inspect exact repository review', { exact: true }).waitFor();
await p.getByText('1 file · 96 bytes', { exact: true }).waitFor();
await p.screenshot({ path: join(out, 'account-repository-summary-dark.png') });
await p.getByText('Inspect exact repository review', { exact: true }).click();
await p.getByLabel('Exact connected repository review').waitFor();
let traffic = await (await fetch('http://127.0.0.1:4331/traffic')).json();
if (traffic.blobReads !== 0 || traffic.tokenGrants !== 1)
  throw Error('Source fetched before approval');
const review = JSON.parse(await p.getByLabel('Exact connected repository review').inputValue());
if (review.files.length !== 1 || review.omittedEntries !== 1 || review.commit !== 'a'.repeat(40))
  throw Error('Wrong source selection');
await p.screenshot({ path: join(out, 'account-repository-review-dark.png') });
await p.getByRole('button', { name: 'Cancel repository connection', exact: true }).click();
await p.getByRole('button', { name: 'Review read-only source connection', exact: true }).click();
if (await p.getByRole('button', { name: 'Download reviewed source copy', exact: true }).isEnabled())
  throw Error('Exact repository review not required');
await p.getByText('Inspect exact repository review', { exact: true }).click();
await p.getByRole('button', { name: 'Download reviewed source copy', exact: true }).click();
await p.getByRole('button', { name: 'fixture.py', exact: true }).click();
await p.getByRole('button', { name: 'Prepare source snippet review', exact: true }).waitFor();
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.screenshot({ path: join(out, 'account-repository-source-light.png') });
traffic = await (await fetch('http://127.0.0.1:4331/traffic')).json();
if (traffic.blobReads !== 1 || traffic.tokenGrants !== 3) throw Error('Unexpected source fetches');
let calls = 0;
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['ask_agent', 'start_request'].includes(r.postDataJSON().command)
  )
    calls++;
});
await p.getByRole('button', { name: 'Prepare source snippet review', exact: true }).click();
if (calls) throw Error('Source automatically shared/executed');
await b.close();
console.log(
  'PASS separate GitHub personal app exact read-only grant,metadata review,cancel/no source bytes,signed appJWT,exact source copy,source view,no execution/model disclosure',
);
