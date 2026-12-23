import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1600, height: 1100 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Protocol', { exact: true }).click();
await p.getByRole('option', { name: 'gRPC', exact: true }).click();
await p.getByLabel('Request URL').fill('grpc://127.0.0.1:4322');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p
  .getByLabel('Request body')
  .fill(
    JSON.stringify({ service: 'fixture.Echo', method: 'Bidi', interactive: true, message: [] }),
  );
await p.getByLabel('gRPC descriptor set file').setInputFiles({
  name: 'fixture.protoset',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(fs.readFileSync(process.env.INTEND_GRPC_DESCRIPTOR, 'utf8'), 'base64'),
});
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByRole('button', { name: 'Send gRPC message', exact: true }).waitFor();
await p.getByRole('button', { name: 'Send gRPC message', exact: true }).isEnabled();
await p.getByLabel('gRPC interactive message JSON').fill('{}');
await p.getByRole('button', { name: 'Send gRPC message', exact: true }).click();
await p
  .getByText('Error: Use {message:{...}} for one literal ProtoJSON message', { exact: true })
  .waitFor();
await p
  .getByLabel('gRPC interactive message JSON')
  .fill(JSON.stringify({ message: { text: 'first-interactive-雪' } }));
await p.getByRole('button', { name: 'Send gRPC message', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent?.includes('first-interactive-雪'),
);
if (
  await p
    .getByText('Error: Use {message:{...}} for one literal ProtoJSON message', { exact: true })
    .count()
)
  throw Error('Stale refusal after successful send');
if (!(await p.locator('.response-heading').innerText()).includes('running'))
  throw Error('Response only after completion,not interactive');
await p
  .getByLabel('gRPC interactive message JSON')
  .fill(JSON.stringify({ message: { text: 'second-interactive' } }));
await p.getByRole('button', { name: 'Send gRPC message', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent?.includes('second-interactive'),
);
await p.getByLabel('gRPC interactive message JSON').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'grpc-interactive-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(250);
await p.screenshot({ path: join(out, 'grpc-interactive-light.png') });
await p.getByRole('button', { name: 'Half-close gRPC stream', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!(await p.getByRole('button', { name: 'Send gRPC message', exact: true }).isDisabled()))
  throw Error('Late send not disabled');
if (!(await p.locator('.response-heading').innerText()).includes('gRPC OK (0)'))
  throw Error('Wrong final status');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('running'),
);
await p.getByRole('button', { name: 'Stop', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('cancelled'),
);
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
const saved = JSON.parse(await p.getByLabel('Request body').inputValue());
if (
  !saved.interactive ||
  saved.message.length ||
  JSON.stringify(saved).includes('first-interactive')
)
  throw Error('Composer messages persisted');
fs.writeFileSync(
  join(out, 'grpc-interactive-results.json'),
  JSON.stringify({
    actualBidiResponseBeforeHalfClose: true,
    manualOrderedUTF8: true,
    invalidSendRefused: true,
    halfCloseCompletes: true,
    lateSendDisabled: true,
    cancelNotSuccess: true,
    composerNotSaved: true,
  }),
);
await b.close();
