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
p.on('dialog', (d) => d.accept());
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
await p.locator('.tree-request').filter({ hasText: 'Explore GraphQL' }).dblclick();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/graphql-abstract');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p
  .getByLabel('Request body', { exact: true })
  .fill('query One{ projects { __typename ... on Project { id count } } }');
await p.getByLabel('GraphQL variables', { exact: true }).fill('{}');
await p.getByRole('button', { name: 'Send', exact: true }).click();
try {
  await p.waitForFunction(
    () => document.querySelector('.response-heading')?.textContent.includes('complete'),
    {},
    { timeout: 12000 },
  );
} catch (e) {
  await p.screenshot({ path: join(out, 'failure.png') });
  console.log(await p.locator('body').innerText());
  throw e;
}
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByLabel('GraphQL schema file').setInputFiles({
  name: 'fixture.graphql',
  mimeType: 'text/plain',
  buffer: Buffer.from(
    'type Query{projects:[Node!]!}interface Node{id:ID!} type Project implements Node{id:ID! count:Int}',
  ),
});
await p.getByRole('button', { name: 'Check matching response offline', exact: true }).click();
const result = p.getByLabel('GraphQL query check result');
await result.waitFor();
let report = JSON.parse(await result.inputValue());
if (
  report.state !== 'violated' ||
  !report.issues.some((x) => x.path.endsWith('/count')) ||
  sends !== 1 ||
  models
)
  throw Error('Response contract mismatch/traffic');
await result.scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graphql-abstract-response-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'graphql-abstract-response-light.png') });
await p.getByLabel('GraphQL schema file').setInputFiles({
  name: 'matching.graphql',
  mimeType: 'text/plain',
  buffer: Buffer.from(
    'type Query{projects:[Node!]!}interface Node{id:ID!} type Project implements Node{id:ID! count:Int}',
  ),
});
await p
  .getByRole('button', { name: 'Check matching response offline', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graphql-abstract-response-controls-light.png') });
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p
  .getByLabel('Request body', { exact: true })
  .fill('query One{ projects { __typename ... on Project { id } } }');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByLabel('GraphQL schema file').setInputFiles({
  name: 'matching.graphql',
  mimeType: 'text/plain',
  buffer: Buffer.from(
    'type Query{projects:[Node!]!}interface Node{id:ID!} type Project implements Node{id:ID!}',
  ),
});
await p.getByRole('button', { name: 'Check matching response offline', exact: true }).click();
await result.waitFor();
report = JSON.parse(await result.inputValue());
if (
  report.state !== 'incomplete' ||
  !report.unsupported.some((x) => x.code.includes('conditional')) ||
  sends !== 2 ||
  models
)
  throw Error('Matchingresponsefailed/extra traffic');
await result.scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'graphql-abstract-conditional-light.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed');
if (
  !(await p
    .getByRole('button', { name: 'Check matching response offline', exact: true })
    .isDisabled()) ||
  (await result.count())
)
  throw Error('Stale response retained');
await b.close();
