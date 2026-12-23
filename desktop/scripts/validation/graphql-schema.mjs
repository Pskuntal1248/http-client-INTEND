import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let apiSends = 0;
p.on('request', (r) => {
  if (r.url().includes(':4320')) apiSends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Explore GraphQL', exact: false }).first().click();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByLabel('GraphQL schema file').setInputFiles({
  name: 'fixture.graphql',
  mimeType: 'text/plain',
  buffer: Buffer.from(
    '"Project API documentation" type Query { project(id: ID!): Project } type Project { id: ID! "Project display name" title: String } enum State { READY DONE }',
  ),
});
await p.getByRole('button', { name: 'Project ObjectType', exact: true }).click();
await p.locator('.schema-type-doc').waitFor();
if (!(await p.locator('.schema-type-doc').innerText()).includes('Project display name'))
  throw Error('Descriptions missing');
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let i = 0; i < 10; i++) await p.keyboard.press('ArrowDown');
await p.locator('.request-editor').evaluate((el) => (el.scrollTop = 0));
await p.screenshot({ path: join(output, 'graphql-schema-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(500);
await p.screenshot({ path: join(output, 'graphql-schema-light.png'), fullPage: true });
await p.getByRole('button', { name: 'Validate local schema structure', exact: true }).click();
await p.getByText('Structure checks passed', { exact: true }).waitFor();
await p.screenshot({ path: join(output, 'graphql-validation-light.png'), fullPage: true });
await p.getByLabel('GraphQL schema file').setInputFiles({
  name: 'missing.graphql',
  mimeType: 'text/plain',
  buffer: Buffer.from('type Query { project: MissingType }'),
});
await p.getByRole('button', { name: 'Validate local schema structure', exact: true }).click();
await p.getByText('Structure problems found', { exact: true }).waitFor();
await p.screenshot({ path: join(output, 'graphql-validation-error-light.png'), fullPage: true });
await p.getByLabel('Filter schema types').fill('Query');
if ((await p.locator('.schema-type-list button').count()) !== 1)
  throw Error('Schema filter failed');
await p.getByLabel('GraphQL schema file').setInputFiles({
  name: 'bad.graphql',
  mimeType: 'text/plain',
  buffer: Buffer.from('type Query {'),
});
await p.waitForFunction(() =>
  document.querySelector('.graphql-docs')?.textContent?.includes('Schema SDL is invalid'),
);
if (await p.locator('.schema-type-doc').count()) throw Error('Bad schema left stale docs');
if (apiSends) throw Error('Schema viewer sent server traffic');
fs.writeFileSync(
  join(output, 'schema-results.json'),
  JSON.stringify({
    javaSdlParser: true,
    descriptions: true,
    types: true,
    filter: true,
    invalidClears: true,
    noServerTraffic: true,
  }),
);
await b.close();
