import { chromium } from 'playwright-core';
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
let calls = 0;
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['start_request', 'ask_agent'].includes(r.postDataJSON().command)
  )
    calls++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByText('Compare two local OpenAPI specs', { exact: true }).click();
const before = {
    openapi: '3.1.0',
    paths: {
      '/x': { get: { responses: { 200: { content: { 'application/json': {} } } } }, post: {} },
    },
  },
  after = {
    openapi: '3.1.0',
    paths: {
      '/x': {
        get: {
          parameters: [{ in: 'query', name: 'PRIVATE_PARAMETER', required: true }],
          responses: { 200: {} },
        },
      },
    },
  };
for (const [which, spec] of [
  ['Before', before],
  ['After', after],
]) {
  await p.getByLabel(which + ' OpenAPI spec').setInputFiles({
    name: which + '.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(spec)),
  });
  await p
    .getByText(which.toLowerCase() + ': ' + which + '.json loaded locally', { exact: true })
    .waitFor();
}
await p.getByLabel('OpenAPI comparison kind').selectOption('risk');
await p.getByRole('button', { name: 'Compare specs offline', exact: true }).click();
await p.getByLabel('OpenAPI change-risk review').waitFor();
const r = JSON.parse(await p.getByLabel('OpenAPI change-risk review').inputValue());
if (
  r.state !== 'incomplete' ||
  r.findings.length !== 3 ||
  JSON.stringify(r).includes('PRIVATE_PARAMETER') ||
  calls
)
  throw Error('Riskwrong/privacy/traffic');
await p.getByLabel('OpenAPI change-risk review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'spec-risk.png') });
await p.getByLabel('OpenAPI comparison kind').selectOption('structural');
if (await p.getByLabel('OpenAPI change-risk review').count()) throw Error('Stalerisk');
await p.getByRole('button', { name: 'Compare specs offline', exact: true }).click();
await p.getByLabel('OpenAPI structural diff').waitFor();
if (
  JSON.parse(await p.getByLabel('OpenAPI structural diff').inputValue()).removedOperations[0] !==
    'POST /x' ||
  calls
)
  throw Error('Structuralregression');
await b.close();
