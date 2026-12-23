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
await p.locator('.request-options').getByRole('tab', { name: 'gRPC', exact: true }).click();
await p.getByLabel('gRPC descriptor file').setInputFiles(join(out, 'fixture.pb'));
await p.waitForFunction(
  () => document.querySelector('[aria-label="gRPC method"]')?.value === 'fixture.Echo/Say',
);
await p.getByLabel('gRPC method').selectOption('fixture.Echo/Stream');
await p.getByLabel('gRPC endpoint').fill('http://127.0.0.1:4322');
await p.getByLabel('gRPC request JSON').fill('{"text":"fixture-private-雪"}');
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
await p.getByLabel('gRPC review').waitFor();
if (fs.existsSync(join(out, 'grpc-stream-received.txt'))) throw Error('Reviewexecuted');
await p.getByRole('button', { name: 'Decline gRPC call', exact: true }).click();
if (fs.existsSync(join(out, 'grpc-stream-received.txt'))) throw Error('Declineexecuted');
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
await p.getByLabel('gRPC review').waitFor();
await p.getByLabel('gRPC review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'grpc-stream-review.png') });
await p.getByLabel('Approve gRPC call').check();
await p.getByRole('button', { name: 'Send reviewed gRPC call', exact: true }).click();
await p.waitForTimeout(2000);
console.log(await p.getByLabel('gRPC result').inputValue());
await p.waitForFunction(() =>
  document.querySelector('[aria-label="gRPC result"]')?.value.includes('"state": "completed"'),
);
const report = JSON.parse(await p.getByLabel('gRPC result').inputValue());
if (
  report.messageCount !== 3 ||
  report.messages.length !== 3 ||
  !report.messages.every((m) => JSON.parse(m).text === 'fixture-private-雪')
)
  throw Error('Streammessageswrong');
if (fs.readFileSync(join(out, 'grpc-stream-received.txt'), 'utf8') !== 'fixture-private-雪')
  throw Error('Wirechanged');
await p.getByLabel('gRPC result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'grpc-stream-result.png') });
await p.getByLabel('gRPC request JSON').fill('{"text":"fixture-hold"}');
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
await p.getByLabel('Approve gRPC call').check();
await p.getByRole('button', { name: 'Send reviewed gRPC call', exact: true }).click();
await p.waitForTimeout(500);
await p.getByRole('button', { name: 'Cancel gRPC call', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="gRPC result"]')?.value.includes('grpc-error'),
);
const cancelled = JSON.parse(await p.getByLabel('gRPC result').inputValue());
if (cancelled.messages || cancelled.state === 'completed') throw Error('Cancelledpartialsuccess');
await b.close();
