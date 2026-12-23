import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let starts = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'start_request') starts++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const req = (name, auth) => ({
    name,
    request: {
      method: 'GET',
      url: 'http://127.0.0.1:4320/postman-auth-check',
      ...(auth ? { auth } : {}),
    },
  }),
  doc = {
    info: {
      name: 'Auth migration',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    auth: { type: 'bearer', bearer: [{ key: 'token', value: 'fixture-bearer' }] },
    item: [
      req('Inherited bearer'),
      {
        name: 'Private folder',
        auth: {
          type: 'basic',
          basic: [
            { key: 'username', value: 'user' },
            { key: 'password', value: 'fixture-basic' },
          ],
        },
        item: [req('Inherited basic'), req('Public override', { type: 'noauth' })],
      },
      req('Header key', {
        type: 'apikey',
        apikey: [
          { key: 'in', value: 'header' },
          { key: 'key', value: 'X-Custom-Credential' },
          { key: 'value', value: 'fixture-custom-key' },
        ],
      }),
    ],
  };
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'auth.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const review = p.getByLabel('Review JSON');
if (!(await review.inputValue()).includes('fixture-bearer')) throw Error('notreviewed');
await review.evaluate((e) => {
  e.scrollTop = 200;
});
await p.screenshot({ path: join(out, 'postman-auth-review.png') });
if (starts) throw Error('auto-send');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
for (const [name, type] of [
  ['Inherited bearer', 'Bearer token'],
  ['Inherited basic', 'Basic authentication'],
  ['Header key', 'API key (header)'],
]) {
  await p.getByRole('button', { name, exact: false }).first().click();
  await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
  if (!(await p.getByLabel('Auth type').filter({ hasText: type }).count()))
    throw Error('wrongauth ' + name);
  await p.getByRole('button', { name: 'Send', exact: true }).click();
  await p
    .locator('.response-view')
    .getByText('true', { exact: false })
    .waitFor({ timeout: 6000 })
    .catch(async (e) => {
      console.log(await p.locator('body').innerText());
      throw e;
    });
}
await p.screenshot({ path: join(out, 'postman-auth-applied.png') });
await p.getByRole('button', { name: 'Public override', exact: false }).first().click();
if (!(await p.getByLabel('Auth type').filter({ hasText: 'No authentication' }).count()))
  throw Error('noauthoverride');
await p.keyboard.press('Control+s');
await p.waitForTimeout(350);
const saved = fs.readFileSync(join(out, 'data', 'workspace-v3.json'), 'utf8');
if (['fixture-bearer', 'fixture-basic', 'fixture-custom-key'].some((v) => saved.includes(v)))
  throw Error('savedsecret');
await p.reload();
await p.getByLabel('Request URL').waitFor();
const w = JSON.parse(saved);
if (w.requests.filter((r) => r.collection.startsWith('Auth migration')).some((r) => r.auth.secret))
  throw Error('restoredsecret');
if (starts !== 3) throw Error('unexpectedstarts');
fs.writeFileSync(
  join(out, 'postman-auth-proof.json'),
  JSON.stringify(
    {
      reviewBeforeApply: true,
      collectionBearer: true,
      folderBasic: true,
      requestHeaderKey: true,
      noauthOverride: true,
      verifiedWireSends: starts,
      secretsExcludedFromSavedFile: true,
      reload: true,
    },
    null,
    2,
  ),
);
await b.close();
