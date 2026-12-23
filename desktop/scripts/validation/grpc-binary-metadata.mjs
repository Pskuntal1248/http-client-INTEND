import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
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
await p.getByLabel('Protocol', { exact: true }).click();
await p.getByRole('option', { name: 'gRPC', exact: true }).click();
await p.getByLabel('Request URL').fill('grpc://127.0.0.1:4322');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
const config = { service: 'fixture.Echo', method: 'Unary', message: { text: 'actual gRPC 雪' } };
await p.getByLabel('Request body').fill(JSON.stringify(config));
await p.getByLabel('gRPC descriptor set file').setInputFiles({
  name: 'fixture.protoset',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(fs.readFileSync(process.env.INTEND_GRPC_DESCRIPTOR, 'utf8'), 'base64'),
});
await p.locator('.request-options').getByRole('tab', { name: 'Headers', exact: true }).click();
await p.getByRole('button', { name: 'Add row', exact: true }).click();
await p.getByLabel('Key', { exact: true }).first().fill('fixture-bin');
await p.getByLabel('Value', { exact: true }).first().fill('AP9B');
await p.getByRole('button', { name: 'Add row', exact: true }).click();
await p.getByLabel('Key', { exact: true }).nth(1).fill('fixture-ascii');
await p.getByLabel('Value', { exact: true }).nth(1).fill('plain');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
let got = JSON.parse(fs.readFileSync(join(output, 'grpc-metadata.json'), 'utf8'));
if (got.binary !== 'AP9B' || got.ascii !== 'plain') throw Error('Metadata wire bytes wrong');
await p.getByText('gRPC metadata:', { exact: false }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(output, 'grpc-binary-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(250);
await p.screenshot({ path: join(output, 'grpc-binary-light.png') });
await p.getByLabel('Value', { exact: true }).first().fill('QR==');
fs.unlinkSync(join(output, 'grpc-metadata.json'));
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('error'),
);
if (fs.existsSync(join(output, 'grpc-metadata.json')))
  throw Error('Malformed binary value reached server');
fs.writeFileSync(
  join(output, 'grpc-binary-results.json'),
  JSON.stringify({ actualDecodedBinary: true, asciiUnchanged: true, malformedNoCall: true }),
);
await b.close();
