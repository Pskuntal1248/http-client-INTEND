import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1100 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let complete = 0,
  apis = 0;
p.on('request', (r) => {
  const body = r.postData() || '';
  if (r.url().endsWith('/command')) {
    if (body.includes('pkce_complete')) complete++;
    if (body.includes('start_request')) apis++;
  }
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type', { exact: true }).click();
await p.getByRole('option', { name: 'OAuth 2.0 client credentials', exact: true }).click();
await p.getByLabel('OAuth token endpoint').fill('http://127.0.0.1:4320/pkce-token');
await p.getByLabel('OAuth client ID').fill('fixture-public-client');
await p.getByLabel('OAuth scope').fill('read:fixture');
await p.getByLabel('PKCE authorization endpoint').fill('http://127.0.0.1:4320/authorize');
await p.getByLabel('Capture PKCE callback locally').check();
await p.getByRole('button', { name: 'Prepare PKCE URL locally', exact: true }).click();
await p.getByLabel('PKCE authorization URL').waitFor();
const url = new URL(await p.getByLabel('PKCE authorization URL').inputValue());
if (
  url.searchParams.get('code_challenge_method') !== 'S256' ||
  fs.existsSync(join(out, 'pkce-exchange.json'))
)
  throw Error('Preparation sent or wrong method');
const redirect = url.searchParams.get('redirect_uri');
const wrong = await fetch(redirect + '?code=fixture&state=wrong');
if (wrong.status !== 400) throw Error('Wrong state accepted');
const captured = await fetch(
  redirect + '?code=private-fixture-code&state=' + url.searchParams.get('state'),
);
if (captured.status !== 200 || fs.existsSync(join(out, 'pkce-exchange.json')))
  throw Error('Capture exchanged');
await p.getByRole('button', { name: 'Exchange PKCE code explicitly', exact: true }).waitFor();
await p.waitForFunction(
  () =>
    !Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent === 'Exchange PKCE code explicitly',
    )?.disabled,
);
await p.getByRole('button', { name: 'Exchange PKCE code explicitly', exact: true }).click();
await p.getByRole('heading', { name: 'Review PKCE token exchange', exact: true }).waitFor();
await p.screenshot({ path: join(out, 'pkce-exchange-review-dark.png') });
await p.getByRole('button', { name: 'Cancel token exchange review', exact: true }).click();
if (complete || apis) throw Error('Decline sent');
await p.locator('.pkce-oauth h3').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'pkce-loopback-start-dark.png') });
await p
  .getByRole('button', { name: 'Exchange PKCE code explicitly', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'pkce-loopback-review-dark.png') });
await p.evaluate(() => {
  document.documentElement.dataset.theme = 'light';
  document.documentElement.style.colorScheme = 'light';
});
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'pkce-loopback-review-light.png') });
const contrast = await p.evaluate(() => {
  const nodes = [
    document.querySelector('.tree-request.current'),
    document.querySelector('.request-tab.active'),
    document.querySelector('.request-tab.active>button'),
  ];
  return nodes.map((n) => ({
    color: getComputedStyle(n).color,
    background: getComputedStyle(n).backgroundColor,
  }));
});
if (
  contrast.some((x) => Number(x.color.match(/\d+/)[0]) > 70) ||
  contrast.slice(0, 2).some((x) => Number(x.background.match(/\d+/)[0]) < 210)
)
  throw Error('Light selected row/tab contrast wrong ' + JSON.stringify(contrast));
await p.getByRole('button', { name: 'Exchange PKCE code explicitly', exact: true }).click();
await p.getByRole('heading', { name: 'Review PKCE token exchange', exact: true }).waitFor();
await p.screenshot({ path: join(out, 'pkce-exchange-review-light.png') });
await p.getByRole('button', { name: 'Exchange reviewed PKCE code once', exact: true }).click();
await p.waitForFunction(() =>
  [...document.querySelectorAll('.device-oauth [role=status]')].some((e) =>
    e.textContent.includes('authorized'),
  ),
);
const wire = JSON.parse(fs.readFileSync(join(out, 'pkce-exchange.json'), 'utf8'));
if (
  wire.challenge !== url.searchParams.get('code_challenge') ||
  wire.code[0] !== 'private-fixture-code' ||
  wire.grant[0] !== 'authorization_code' ||
  wire.hasSecret ||
  complete !== 1 ||
  apis
)
  throw Error('Wire mismatch/implicitAPI');
await p.screenshot({ path: join(out, 'pkce-loopback-result.png') });
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
const saved = fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8');
if (
  saved.includes('fixture-pkce-bearer') ||
  saved.includes('fixture-pkce-refresh') ||
  saved.includes('private-fixture-code') ||
  saved.includes(url.searchParams.get('state'))
)
  throw Error('Session secrets saved');
await b.close();
