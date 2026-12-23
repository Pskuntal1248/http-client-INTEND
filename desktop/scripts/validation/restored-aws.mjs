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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/aws');
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type', { exact: true }).click();
await p.getByRole('option', { name: 'AWS SigV4 (raw HTTP subset)', exact: true }).click();
await p.getByLabel('AWS access key ID').fill('AKIDEXAMPLE');
await p.getByLabel('AWS region').fill('us-east-1');
await p.getByLabel('AWS service').fill('execute-api');
await p.getByLabel('AWS session token', { exact: true }).fill('fixture-session');
await p.locator('.auth-fields input[type=password]').last().fill('fixture-secret');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
const result = JSON.parse(
  await p
    .locator('.response-code pre')
    .innerText()
    .catch(() => p.locator('.code-preview pre').innerText()),
);
if (!result.signed || !result.tokenPresent) throw Error('AWS headers missing');
await p.screenshot({ path: join(out, 'aws-signing.png') });
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(400);
const stored = fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8');
if (
  stored.includes('fixture-secret') ||
  stored.includes('fixture-session') ||
  !stored.includes('awsSigV4')
)
  throw Error('AWS persistencewrong');
await p.getByRole('button', { name: 'Clear authentication secret', exact: true }).click();
await p.waitForTimeout(200);
if (await p.getByLabel('AWS session token', { exact: true }).inputValue())
  throw Error('Token not cleared');
await b.close();
