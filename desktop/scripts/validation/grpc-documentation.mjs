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
let sends = 0;
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['grpc_prepare', 'grpc_send', 'start_request', 'ask_agent'].includes(r.postDataJSON().command)
  )
    sends++;
});
const before = await p.getByLabel('gRPC request JSON').inputValue();
await p
  .getByRole('button', { name: 'Inspect selected method fields offline', exact: true })
  .click();
await p.getByLabel('gRPC method documentation').waitFor();
let docs = JSON.parse(await p.getByLabel('gRPC method documentation').inputValue());
if (
  docs.method !== 'fixture.Echo/Say' ||
  docs.messages[0].fields[0].jsonName !== 'text' ||
  sends ||
  fs.existsSync(join(out, 'grpc-received.txt')) ||
  (await p.getByLabel('gRPC request JSON').inputValue()) !== before
)
  throw Error('Wrong docs/implicit request edit or network');
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let i = 0; i < 15; i++) await p.keyboard.press('ArrowDown');
await p.getByLabel('gRPC method documentation').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'grpc-method-docs-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'grpc-method-docs-light.png') });
await p.getByLabel('gRPC method', { exact: true }).selectOption('fixture.Echo/Stream');
if (await p.getByLabel('gRPC method documentation').count())
  throw Error('Stale docs after method change');
await p
  .getByRole('button', { name: 'Inspect selected method fields offline', exact: true })
  .click();
await p.getByLabel('gRPC method documentation').waitFor();
docs = JSON.parse(await p.getByLabel('gRPC method documentation').inputValue());
if (!docs.serverStreaming || sends) throw Error('Wrong stream docs/traffic');
await b.close();
