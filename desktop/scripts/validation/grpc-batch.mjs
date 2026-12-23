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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'gRPC', exact: true }).click();
await p.getByLabel('gRPC descriptor file').setInputFiles(join(out, 'batch.pb'));
await p.getByLabel('gRPC method').selectOption('fixture.Batch/Client');
await p.getByLabel('gRPC endpoint').fill('http://127.0.0.1:4322');
await p.getByLabel('gRPC request JSON').fill('[{"text":"first-雪"},{"text":"second"}]');
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
await p.getByLabel('gRPC review').waitFor();
if (fs.existsSync(join(out, 'batch-calls.txt'))) throw Error('Review sent traffic');
const review = JSON.parse(await p.getByLabel('gRPC review').inputValue());
if (!review.clientStreaming || review.serverStreaming || !review.message.includes('first-雪'))
  throw Error('Review wrong');
await p.getByRole('button', { name: 'Decline gRPC call', exact: true }).click();
if (fs.existsSync(join(out, 'batch-calls.txt'))) throw Error('Decline sent traffic');
async function send(method) {
  await p.getByLabel('gRPC method').selectOption(method);
  await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
  await p.getByLabel('Approve gRPC call').check();
  await p.getByRole('button', { name: 'Send reviewed gRPC call', exact: true }).click();
  await p.waitForFunction(() =>
    document.querySelector('[aria-label="gRPC result"]')?.value.includes('"state": "completed"'),
  );
  return JSON.parse(await p.getByLabel('gRPC result').inputValue());
}
const client = await send('fixture.Batch/Client');
if (
  client.sentMessages !== 2 ||
  client.messageCount !== 1 ||
  !client.messages[0].includes('second')
)
  throw Error('Client batch wrong');
const bidi = await send('fixture.Batch/Bidi');
if (
  bidi.messageCount !== 2 ||
  !bidi.messages[0].includes('first-雪') ||
  !bidi.messages[1].includes('second') ||
  fs.readFileSync(join(out, 'batch-Bidi.txt'), 'utf8') !== 'first-雪\nsecond\n'
)
  throw Error('Bidi order wrong');
await p.getByLabel('gRPC result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'grpc-batch-result-dark.png') });
await p.getByLabel('gRPC method').selectOption('fixture.Batch/Bidi');
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
await p.getByLabel('gRPC review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'grpc-batch-review-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(350);
await p.screenshot({ path: join(out, 'grpc-batch-review-light.png') });
await p.getByLabel('gRPC request JSON').fill('[{"text":"changed"}]');
if (await p.getByLabel('gRPC review').count()) throw Error('Edited batch retains approval');
await p.getByLabel('gRPC method').selectOption('fixture.Batch/Slow');
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
await p.getByLabel('Approve gRPC call').check();
await p.getByRole('button', { name: 'Send reviewed gRPC call', exact: true }).click();
await p.waitForTimeout(150);
await p.getByRole('button', { name: 'Cancel gRPC call', exact: true }).click();
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).waitFor();
await p.waitForTimeout(200);
if ((await p.getByLabel('gRPC result').inputValue()).includes('"state": "completed"'))
  throw Error('Cancel claimed complete');
fs.writeFileSync(
  join(out, 'grpc-batch-results.json'),
  JSON.stringify({
    actualClientBatch: true,
    actualBidiBatch: true,
    utf8Order: true,
    noReviewTraffic: true,
    declineNoTraffic: true,
    editInvalidates: true,
    cancelNotComplete: true,
  }),
);
await b.close();
