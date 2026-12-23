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
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByText('Explore GraphQL', { exact: true }).first().click();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByLabel('GraphQL schema file').setInputFiles({
  name: 'fixture.graphql',
  mimeType: 'text/plain',
  buffer: Buffer.from('type Query { projects:[Project!]! } type Project{id:ID! name:String!}'),
});
await p.getByRole('button', { name: 'Check current query offline', exact: true }).waitFor();
await p.getByRole('button', { name: 'Check current query offline', exact: true }).click();
await p.getByLabel('GraphQL query check result').waitFor();
let result = JSON.parse(await p.getByLabel('GraphQL query check result').inputValue());
if (!result.valid || sends) throw Error('Validqueryfailed/sent');
await p.getByLabel('GraphQL query check result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graphql-query-pass.png') });
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('Request body', { exact: true }).fill('query { projects { missing } }');
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
if (await p.getByLabel('GraphQL query check result').count()) throw Error('Staleresult');
await p.getByLabel('GraphQL schema file').setInputFiles({
  name: 'fixture.graphql',
  mimeType: 'text/plain',
  buffer: Buffer.from('type Query { projects:[Project!]! } type Project{id:ID! name:String!}'),
});
await p.getByRole('button', { name: 'Check current query offline', exact: true }).click();
await p.getByLabel('GraphQL query check result').waitFor();
result = JSON.parse(await p.getByLabel('GraphQL query check result').inputValue());
if (result.valid || !result.issues.length || sends) throw Error('Badquerypassed/sent');
await p.getByLabel('GraphQL query check result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graphql-query-issues.png') });
await b.close();
