import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const doc = {
  info: {
    name: 'Imported bodies',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  item: [
    {
      name: 'Encoded form',
      request: {
        method: 'POST',
        url: 'http://127.0.0.1:4320/echo-data',
        body: {
          mode: 'urlencoded',
          urlencoded: [
            { key: 'a b', value: 'é+&=' },
            { key: 'a b', value: 'two' },
            { key: 'omitted', value: 'SECRET', disabled: true },
          ],
        },
      },
    },
    {
      name: 'GraphQL body',
      request: {
        method: 'POST',
        url: 'http://127.0.0.1:4320/echo-data',
        body: {
          mode: 'graphql',
          graphql: {
            query: 'query Named($id:ID!){item(id:$id){id}}',
            variables: '{"id":"reviewed"}',
            operationName: 'Named',
          },
        },
      },
    },
  ],
};
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'bodies.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const review = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (
  review.requests[1].protocol !== 'graphql' ||
  review.requests[0].body !== 'a+b=%C3%A9%2B%26%3D&a+b=two'
)
  throw Error('Review not exact');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
for (const name of ['Encoded form', 'GraphQL body']) {
  await p.getByRole('button', { name, exact: false }).first().click();
  await p.getByRole('button', { name: 'Send', exact: true }).click();
  await p.waitForFunction(() =>
    document.querySelector('.response-heading')?.textContent?.includes('complete'),
  );
  const reply = JSON.parse(await p.locator('.code-preview pre').innerText());
  if (name === 'Encoded form') {
    if (
      reply.body !== 'a+b=%C3%A9%2B%26%3D&a+b=two' ||
      reply.type !== 'application/x-www-form-urlencoded'
    )
      throw Error('Form wire differs');
  } else {
    const payload = JSON.parse(reply.body);
    if (
      payload.query !== doc.item[1].request.body.graphql.query ||
      payload.variables.id !== 'reviewed' ||
      payload.operationName !== 'Named' ||
      reply.type !== 'application/json'
    )
      throw Error('GraphQL wire differs');
  }
}
await p.screenshot({ path: join(output, 'postman-body-echo.png'), fullPage: true });
const before = await p.locator('.tree-request').count();
const invalid = structuredClone(doc);
invalid.item[1].request.body = { mode: 'file', file: { src: '/private/unread' } };
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'unsupported.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(invalid)),
  });
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('No partial import'),
);
if (
  (await p.locator('.tree-request').count()) !== before ||
  (await p.getByRole('heading', { name: 'Review import', exact: true }).count())
)
  throw Error('Rejected import partly applied');
fs.writeFileSync(
  join(output, 'postman-body-results.json'),
  JSON.stringify({
    reviewed: true,
    formUtf8Escaping: true,
    repeatedFields: true,
    disabledOmitted: true,
    graphqlQueryVariablesOperationName: true,
    wireEcho: true,
    unsupportedBatchAtomicReject: true,
  }),
);
await b.close();
