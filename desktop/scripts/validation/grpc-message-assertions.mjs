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
const config = { service: 'fixture.Echo', method: 'Stream', message: { text: 'actual gRPC 雪' } };
await p.getByLabel('Request body').fill(JSON.stringify(config));
await p.getByLabel('gRPC descriptor set file').setInputFiles({
  name: 'fixture.protoset',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(fs.readFileSync(process.env.INTEND_GRPC_DESCRIPTOR, 'utf8'), 'base64'),
});
await p
  .locator('.request-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.getByLabel('Assertion target').first().fill('grpcMessages');
await p
  .getByLabel('Expected value')
  .first()
  .fill('[{"text":"actual gRPC 雪"},{"text":"actual gRPC 雪"}]');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.getByText('Complete ordered protobuf JSON messages compared', { exact: false }).waitFor();
await p.screenshot({ path: join(output, 'grpc-message-assertion-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(250);
await p.screenshot({ path: join(output, 'grpc-message-assertion-light.png') });
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p
  .locator('.request-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.getByLabel('Expected value').first().fill('[]');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
if (await p.locator('.test-results .good').count()) throw Error('Wrong ordered array passed');
if (!(await p.locator('.test-results .bad').count())) throw Error('Violation missing');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
const config2 = JSON.parse(await p.getByLabel('Request body').inputValue());
config2.method = 'Slow';
await p.getByLabel('Request body').fill(JSON.stringify(config2));
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('running'),
);
await p.getByRole('button', { name: 'Stop', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('cancelled'),
);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p
  .getByText(
    'grpcMessages needs complete OK server/bidi preview and bounded expected array/schema',
    { exact: false },
  )
  .waitFor();
fs.writeFileSync(
  join(output, 'grpc-message-assertion-results.json'),
  JSON.stringify({
    actualOrderedServerMessages: true,
    wrongArrayViolation: true,
    cancelIncomplete: true,
  }),
);
await b.close();
