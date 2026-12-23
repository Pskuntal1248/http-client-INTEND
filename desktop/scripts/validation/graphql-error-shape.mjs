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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/graphql-error-shape');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('Request body', { exact: true }).fill('query One{ projects { id } }');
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
  buffer: Buffer.from('type Query{projects:[Project!]!}type Project{id:ID! count:Int}'),
});
await p.getByRole('button', { name: 'Check matching response offline', exact: true }).click();
const result = p.getByLabel('GraphQL query check result');
await result.waitFor();
let report = JSON.parse(await result.inputValue());
if (
  report.state !== 'violated' ||
  !report.issues.some((x) => x.path === '/errors/0/path/1'.replace('/errors', '$/errors')) ||
  JSON.stringify(report).includes('PRIVATE_GRAPHQL') ||
  sends !== 1 ||
  models
)
  throw Error('Error metadata shape/privacy/traffic');
await result.scrollIntoViewIfNeeded();
await result.evaluate((e) => (e.scrollTop = 330));
await p.screenshot({ path: join(out, 'graphql-error-shape-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1000);
await p.screenshot({ path: join(out, 'graphql-error-shape-light.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed');
if (await result.count()) throw Error('Stale report retained');
await b.close();
