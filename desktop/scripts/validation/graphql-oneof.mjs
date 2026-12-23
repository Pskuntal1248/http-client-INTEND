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
let sends = 0,
  models = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command')) {
    const n = r.postDataJSON().command;
    if (n === 'start_request') sends++;
    if (n === 'ask_agent') models++;
  }
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByText('Explore GraphQL', { exact: true }).first().click();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p
  .getByLabel('Request body', { exact: true })
  .fill('query One($find:Find){ projects(find:$find){ id } }');
await p
  .getByLabel('GraphQL variables', { exact: true })
  .fill('{"find":{"id":"private-wrong-value","name":"private-wrong-value"}}');
const sdl =
  'input Find @oneOf { id:ID name:String } type Query { projects(find:Find):[Project!]! } type Project { id:ID! }';
const docs = async () => {
  await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
  await p
    .getByLabel('GraphQL schema file')
    .setInputFiles({ name: 'fixture.graphql', mimeType: 'text/plain', buffer: Buffer.from(sdl) });
  await p
    .getByRole('button', { name: 'Check current variable values offline', exact: true })
    .click();
  await p.getByLabel('GraphQL query check result').waitFor();
  return JSON.parse(await p.getByLabel('GraphQL query check result').inputValue());
};
let report = await docs();
if (
  report.state !== 'violated' ||
  JSON.stringify(report).includes('private-wrong-value') ||
  sends ||
  models
)
  throw Error('invalidnotcaught');
await p.getByLabel('GraphQL query check result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graphql-oneof-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1000);
await p.screenshot({ path: join(out, 'graphql-oneof-light.png') });
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('GraphQL variables', { exact: true }).fill('{"find":{"id":"local-id"}}');
report = await docs();
if (report.state !== 'passed' || sends || models) throw Error('validfailed');
await p.getByLabel('GraphQL query check result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graphql-variable-pass.png') });
await b.close();
