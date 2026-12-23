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
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!(await p.locator('.response-heading').innerText()).includes('gRPC OK (0)'))
  throw Error('Actual gRPC status not visible');
if (!(await p.locator('.response-view').innerText()).includes('actual gRPC 雪'))
  throw Error('Unary did not return real response');
await p.screenshot({ path: join(output, 'grpc-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(200);
await p.screenshot({ path: join(output, 'grpc-light.png'), fullPage: true });
const current = JSON.parse(await p.getByLabel('Request body').inputValue());
current.method = 'Stream';
await p.getByLabel('Request body').fill(JSON.stringify(current));
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if ((await p.locator('.response-view').innerText()).split('actual gRPC 雪').length < 3)
  throw Error('Server streaming failed');
current.method = 'Slow';
await p.getByLabel('Request body').fill(JSON.stringify(current));
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent?.includes('actual gRPC 雪'),
);
await p.getByRole('button', { name: 'Stop', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('cancelled'),
);
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
await p.reload();
await p.getByLabel('Request URL').waitFor();
if ((await p.getByLabel('Request URL').inputValue()) !== 'grpc://127.0.0.1:4322')
  throw Error('gRPC persistence failed');
fs.writeFileSync(
  join(output, 'grpc-results.json'),
  JSON.stringify({
    actualHttp2Unary: true,
    serverStreaming: true,
    localDescriptorFile: true,
    utf8: true,
    cancel: true,
    saveReload: true,
  }),
);
await b.close();
