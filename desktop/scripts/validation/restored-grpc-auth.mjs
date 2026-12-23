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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'gRPC', exact: true }).click();
await p.getByLabel('gRPC descriptor file').setInputFiles(join(out, 'fixture.pb'));
await p.waitForFunction(
  () => document.querySelector('[aria-label="gRPC method"]')?.value === 'fixture.Echo/Say',
);
await p.getByLabel('gRPC endpoint').fill('http://127.0.0.1:4322');
await p.getByLabel('Use gRPC bearer').check();
await p.getByLabel('gRPC bearer token').fill('fixture-grpc-secret');
await p.getByLabel('gRPC request JSON').fill('{"text":"fixture-private-雪"}');
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
await p.getByLabel('gRPC review').waitFor();
if (fs.existsSync(join(out, 'grpc-received.txt'))) throw Error('Reviewexecuted');
const review = await p.getByLabel('gRPC review').inputValue();
if (review.includes('fixture-grpc-secret') || !review.includes('Session bearer sent'))
  throw Error('Credentialreviewbad');
await p.getByRole('button', { name: 'Decline gRPC call', exact: true }).click();
if (fs.existsSync(join(out, 'grpc-received.txt'))) throw Error('Declineexecuted');
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
await p.getByLabel('gRPC review').waitFor();
await p.getByLabel('gRPC review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'grpc-auth-review.png') });
await p.getByLabel('Approve gRPC call').check();
await p.getByRole('button', { name: 'Send reviewed gRPC call', exact: true }).click();
await p.waitForTimeout(2000);
console.log(await p.getByLabel('gRPC result').inputValue());
await p.waitForFunction(() =>
  document.querySelector('[aria-label="gRPC result"]')?.value.includes('"state": "completed"'),
);
if (fs.readFileSync(join(out, 'grpc-received.txt'), 'utf8') !== 'fixture-private-雪')
  throw Error('Wirechanged');
await p.getByLabel('gRPC result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'grpc-auth-result.png') });
if (fs.readFileSync(join(out, 'grpc-auth.txt'), 'utf8') !== 'true') throw Error('Authnotonwire');
await p.keyboard.press('Control+s');
if (fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8').includes('fixture-grpc-secret'))
  throw Error('Tokenpersisted');
await b.close();
