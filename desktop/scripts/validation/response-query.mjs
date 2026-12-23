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
const check = (v, m) => {
  if (!v) throw Error(m);
};
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
await p.locator('.response-filter-controls > summary').click();
await p.getByLabel('Response query', { exact: true }).fill('$.data[*].name');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.locator('.query-result').waitFor();
check(
  (await p.locator('.query-result').innerText()).includes('INTEND Workspace'),
  'Java filter did not return values',
);
check((await p.locator('.query-result').innerText()).includes('2 matches'), 'wrong query count');
await p
  .getByLabel('Response query', { exact: true })
  .fill('$.data[?(@.requests > 20 && @.id)].name');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.locator('.query-result').waitFor();
check(
  (await p.locator('.query-result').innerText()).includes('INTEND Workspace'),
  'logical filter failed',
);
check(
  (await p.locator('.query-result').innerText()).includes('1 match'),
  'logical filter count wrong',
);
await p
  .getByLabel('Response query', { exact: true })
  .fill('$.data[?(!@.missing && (@.requests > 20 || @.requests < 20))]');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.locator('.query-result').waitFor();
check(
  (await p.locator('.query-result').innerText()).includes('2 matches'),
  'grouped filter count wrong',
);
await p.getByLabel('Response query', { exact: true }).fill('$..name');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.query-result')?.textContent?.includes('2 matches'),
);
check(
  (await p.locator('.query-result').innerText()).includes('Payments Sandbox'),
  'descendant failed',
);
await p.getByLabel('Response query', { exact: true }).fill('$.data[1,0,1].name');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.query-result')?.textContent?.includes('3 matches'),
);
const union = await p.locator('.query-result pre').innerText();
check(
  JSON.stringify(JSON.parse(union)) ===
    JSON.stringify(['Payments Sandbox', 'INTEND Workspace', 'Payments Sandbox']),
  'union order/duplicates failed',
);
await p.screenshot({ path: join(output, 'query-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(400);
await p.screenshot({ path: join(output, 'query-light.png'), fullPage: true });
await p.getByLabel('Recent response filters (this session)').click();
await p.getByRole('option', { name: 'JSON: $.data[*].name', exact: true }).click();
if ((await p.getByLabel('Response query', { exact: true }).inputValue()) !== '$.data[*].name')
  throw Error('filter recall failed');
await p.getByLabel('Response query', { exact: true }).fill('$.data[0:1].name');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.query-result')?.textContent?.includes('1 matches'),
);
await p.getByLabel('Response query', { exact: true }).fill('$...name');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Filter rejected'),
);
check((await p.locator('.query-result').count()) === 0, 'rejected query left old results');
await p.getByLabel('Response query', { exact: true }).fill('$.data[0].name');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.locator('.query-result').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/special-keys');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent?.includes('a]b'),
);
for (const query of ["$['']", '$["a]b"]', '$["\\u96ea"]']) {
  await p.getByLabel('Response query', { exact: true }).fill(query);
  await p.getByRole('button', { name: 'Filter', exact: true }).click();
  await p.waitForFunction(() =>
    document.querySelector('.query-result')?.textContent?.includes('1 match'),
  );
}
await p.screenshot({ path: join(output, 'query-quoted-light.png'), fullPage: true });
await p.getByRole('button', { name: 'Create a project', exact: false }).first().click();
check((await p.locator('.query-result').count()) === 0, 'switched request leaked query result');
fs.writeFileSync(
  join(output, 'query-results.json'),
  JSON.stringify({
    javaQuery: true,
    wildcards: true,
    matchCount: true,
    unsafeRejected: true,
    staleCleared: true,
    descendants: true,
    unionsOrderedDuplicates: true,
    realNetwork: false,
  }),
);
await b.close();
