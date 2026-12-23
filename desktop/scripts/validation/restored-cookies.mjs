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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/cookie');
async function send(expected) {
  await p.getByRole('button', { name: 'Send', exact: true }).click();
  await p.waitForTimeout(700);
  await p.waitForFunction(() =>
    document.querySelector('.response-heading')?.textContent.includes('complete'),
  );
  if (JSON.parse(await p.locator('.code-preview pre').innerText()).cookiePresent !== expected)
    throw Error('Cookie optinwrong');
}
await send(false);
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByRole('button', { name: 'Inspect session cookie count', exact: true }).click();
await p.waitForTimeout(200);
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Import reviewed response cookies', exact: true }).click();
await p.waitForTimeout(200);
await p.getByLabel('Use session cookies').check();
await send(true);
await p.getByRole('button', { name: 'Inspect session cookie count', exact: true }).click();
await p.waitForTimeout(200);
await p.screenshot({ path: join(out, 'cookies.png') });
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
if (fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8').includes('fixture-private-cookie'))
  throw Error('Cookies saved');
p.once('dialog', async (d) => d.accept());
await p.getByRole('button', { name: 'Clear session cookies', exact: true }).click();
await p.waitForTimeout(200);
await send(false);
await b.close();
