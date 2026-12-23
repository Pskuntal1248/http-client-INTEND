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
  buffer: Buffer.from(
    'type Query{projects:[Project!]!} type Mutation{change(name:String!):Project} type Project{id:ID! name:String!}',
  ),
});
await p.getByText('Create query / mutation draft', { exact: true }).click();
await p.getByRole('button', { name: 'List local root operations', exact: true }).click();
await p.getByLabel('GraphQL draft root field').selectOption('1');
await p.getByRole('button', { name: 'Prepare local GraphQL operation draft', exact: true }).click();
await p.getByLabel('GraphQL operation draft').waitFor();
let draft = JSON.parse(await p.getByLabel('GraphQL operation draft').inputValue());
if (
  !draft.body.startsWith('mutation') ||
  draft.variables !== '{}' ||
  draft.requiredVariables[0].name !== 'name' ||
  sends
)
  throw Error('Draftwrong/implicitnetwork');
draft.variables = '{"name":"reviewed-fixture-name"}';
await p.getByLabel('GraphQL operation draft').fill(JSON.stringify(draft, null, 2));
await p.getByLabel('GraphQL operation draft').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graphql-draft-review.png') });
await p.getByRole('button', { name: 'Apply reviewed GraphQL operation', exact: true }).click();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
if (
  !(await p
    .getByLabel('Request body')
    .inputValue()
    .then((s) => s.startsWith('mutation'))) ||
  (await p.getByLabel('GraphQL operation name').inputValue()) !== 'IntendDraft' ||
  (await p.getByLabel('GraphQL variables').inputValue()) !== '{"name":"reviewed-fixture-name"}' ||
  sends
)
  throw Error('Applywrong/send');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
const saved = JSON.parse(
  fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8'),
).requests.find((r) => r.id === 'gql');
if (saved.variables !== draft.variables || !saved.body.startsWith('mutation'))
  throw Error('Notpersisted');
await p.screenshot({ path: join(out, 'graphql-draft-applied.png') });
await b.close();
