import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const doc = {
  type: 'collection.insomnia.rest/5.0',
  schema_version: '5.1',
  name: 'Modern import',
  collection: [
    {
      name: 'Folder',
      children: [
        {
          name: 'Imported GraphQL',
          method: 'POST',
          url: 'http://127.0.0.1:4320/echo-data',
          scripts: { preRequest: 'throw new Error("MUST_NOT_RUN")' },
          body: {
            mimeType: 'application/graphql',
            text: JSON.stringify({
              query: 'query Modern($id:ID!){item(id:$id){id}}',
              variables: { id: 'reviewed' },
              operationName: 'Modern',
            }),
          },
        },
      ],
    },
  ],
};
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'insomnia.yaml',
    mimeType: 'application/yaml',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const review = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  review.requests[0].collection !== 'Modern import/Folder' ||
  review.requests[0].protocol !== 'graphql' ||
  JSON.stringify(review).includes('MUST_NOT_RUN')
)
  throw Error('Review fidelity');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.getByRole('button', { name: 'Imported GraphQL', exact: false }).first().click();
await p
  .getByRole('tablist', { name: 'Request editor', exact: true })
  .getByRole('tab', { name: 'Body', exact: true })
  .click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
const reply = JSON.parse(JSON.parse(await p.locator('.code-preview pre').innerText()).body);
if (
  reply.variables.id !== 'reviewed' ||
  reply.operationName !== 'Modern' ||
  reply.query !== JSON.parse(doc.collection[0].children[0].body.text).query
)
  throw Error('Wire mismatch');
await p.screenshot({ path: join(output, 'insomnia-graphql-echo.png'), fullPage: true });
const before = await p.locator('.tree-request').count();
doc.collection.push({ name: 'Unsupported', method: 'GRPC', url: 'localhost:50051' });
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'bad-insomnia.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('unsupported protocol'),
);
if ((await p.locator('.tree-request').count()) !== before) throw Error('Partial import');
fs.writeFileSync(
  join(output, 'insomnia-modern-results.json'),
  JSON.stringify({
    modernNested: true,
    graphqlEnvelope: true,
    actualWire: true,
    scriptsNeverImported: true,
    unsupportedProtocolAtomicReject: true,
  }),
);
await b.close();
