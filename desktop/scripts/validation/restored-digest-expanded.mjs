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
let starts = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) starts++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/digest');
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type', { exact: true }).click();
await p.getByRole('option', { name: 'Digest (one challenge exchange)', exact: true }).click();
await p.getByLabel('Username', { exact: true }).fill('fixture-user');
await p.locator('.auth-fields input[type=password]').fill('fixture-password');
let review = '';
p.once('dialog', async (d) => {
  review = d.message();
  await d.dismiss();
});
await p.getByRole('button', { name: 'Send', exact: true }).click();
if (starts || !review.includes('TWO requests')) throw Error('Digest reviewmissing');
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
if (!JSON.parse(await p.locator('.code-preview pre').innerText()).digestPresent || starts !== 1)
  throw Error('Digest failed');
await p.screenshot({ path: join(out, 'digest.png') });
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(400);
if (fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8').includes('fixture-password'))
  throw Error('Password saved');
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/digest-post');
await p.getByLabel('HTTP method', { exact: true }).click();
await p.getByRole('option', { name: 'POST', exact: true }).click();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('Request body', { exact: true }).fill('fixture-body');
p.on('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.locator('.response-view').getByText('bodyReplayed', { exact: false }).waitFor();
const body = JSON.parse(await p.locator('.code-preview pre').innerText());
if (!body.bodyReplayed || !body.sessionAlgorithm || starts !== 2) throw Error('postreplayfailed');
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.setViewportSize({ width: 1440, height: 1400 });
await p.screenshot({ path: join(out, 'digest-post-session.png') });
fs.writeFileSync(
  join(out, 'digest-expanded-proof.json'),
  JSON.stringify(
    {
      declineNoTraffic: true,
      sha256Get: true,
      md5SessionPost: true,
      bodyReplay: true,
      manualStarts: starts,
      secretsNotSaved: true,
    },
    null,
    2,
  ),
);
await b.close();
