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
const config = {
  service: 'fixture.Echo',
  method: 'Unary',
  captureMetadata: true,
  message: { text: 'actual gRPC 雪' },
};
await p.getByLabel('Request body').fill(JSON.stringify(config));
await p.getByLabel('gRPC descriptor set file').setInputFiles({
  name: 'fixture.protoset',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(fs.readFileSync(process.env.INTEND_GRPC_DESCRIPTOR, 'utf8'), 'base64'),
});
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!(await p.locator('.response-heading').innerText()).includes('gRPC OK (0)'))
  throw Error('Actual gRPC status not visible');
if (!(await p.locator('.response-view').innerText()).includes('actual gRPC 雪'))
  throw Error('Unary did not return real response');
await p.locator('.response-options').getByRole('tab', { name: 'Headers', exact: true }).click();
await p.getByText('Response trailers', { exact: true }).waitFor();
const text = await p.locator('.response-headers').innerText();
for (const token of [
  'private-header',
  'private-trailer',
  'AP9B',
  'AAEC',
  'Private custom gRPC metadata',
  'Response headers',
  'Response trailers',
])
  if (!text.includes(token)) throw Error('Missing metadata ' + token);
await p.screenshot({ path: join(output, 'grpc-metadata-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(250);
await p.screenshot({ path: join(output, 'grpc-metadata-light.png') });
const failing = JSON.parse(await p.getByLabel('Request body').inputValue());
failing.method = 'Fail';
await p.getByLabel('Request body').fill(JSON.stringify(failing));
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('error'),
);
await p.locator('.response-options').getByRole('tab', { name: 'Headers', exact: true }).click();
await p.getByText('Response trailers', { exact: true }).waitFor();
if (!(await p.locator('.response-headers').innerText()).includes('private-trailer'))
  throw Error('Error trailers inaccessible');
if ((await p.locator('body').innerText()).includes('fixture private server message'))
  throw Error('Private status description shown');
const config2 = JSON.parse(await p.getByLabel('Request body').inputValue());
config2.captureMetadata = false;
config2.method = 'Unary';
await p.getByLabel('Request body').fill(JSON.stringify(config2));
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p.locator('.response-options').getByRole('tab', { name: 'Headers', exact: true }).click();
await p.getByText('Custom gRPC metadata not captured.', { exact: false }).waitFor();
if ((await p.locator('.response-headers').innerText()).includes('private-header'))
  throw Error('Old captured metadata leaked after optout');
fs.writeFileSync(
  join(output, 'grpc-metadata-results.json'),
  JSON.stringify({
    actualASCIIAndBinaryHeadersTrailers: true,
    optIn: true,
    optOutClearsPrevious: true,
  }),
);
await b.close();
