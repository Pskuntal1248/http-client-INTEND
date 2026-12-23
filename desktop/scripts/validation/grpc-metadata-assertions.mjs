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
await p
  .locator('.request-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.getByLabel('Assertion target').first().fill('grpcTrailer:fixture-trailer-bin');
await p.getByLabel('Expected value').first().fill('AAEC');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p
  .getByText('First captured custom trailer value checked;binary is base64', { exact: false })
  .waitFor();
await p.screenshot({ path: join(output, 'grpc-metadata-assertion-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(250);
await p.screenshot({ path: join(output, 'grpc-metadata-assertion-light.png') });
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
const config2 = JSON.parse(await p.getByLabel('Request body').inputValue());
config2.method = 'Fail';
await p.getByLabel('Request body').fill(JSON.stringify(config2));
await p
  .locator('.request-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.getByLabel('Expected value').first().fill('AAEC');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('error'),
);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p
  .getByText('First captured custom trailer value checked;binary is base64', { exact: false })
  .waitFor();
if (!(await p.locator('.test-results .good').count()))
  throw Error('Expected error status assertion not passed');
await p.screenshot({ path: join(output, 'grpc-metadata-assertion-error-light.png') });
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
config2.captureMetadata = false;
await p.getByLabel('Request body').fill(JSON.stringify(config2));
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('error'),
);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p
  .getByText(
    'Metadata check needs final status,explicit complete capture and supported lowercase custom name/operator',
    { exact: false },
  )
  .waitFor();
if (await p.locator('.test-results .good').count())
  throw Error('Optout metadata assertion falsely passes');
fs.writeFileSync(
  join(output, 'grpc-metadata-assertion-results.json'),
  JSON.stringify({
    actualBinaryTrailerAssertion: true,
    errorTrailersAssertion: true,
    optoutIncomplete: true,
    errorStillRPCError: true,
  }),
);
await b.close();
