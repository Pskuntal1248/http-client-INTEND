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
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/xml-query');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.locator('.response-filter-controls > summary').click();
await p.getByLabel('Response query', { exact: true }).waitFor();
await p.getByLabel('Response query language').click();
await p.getByRole('option', { name: 'XPath', exact: true }).click();
await p.getByLabel('Response query', { exact: true }).fill("//item[@id='a']");
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p
  .getByText(
    '2 matches · XPath bounded child/descendant paths,indexes and exact attribute predicates · read-only, original response unchanged',
    { exact: true },
  )
  .waitFor();
if (!(await p.locator('.query-result').textContent()).includes('C') || sends !== 1)
  throw Error('Wrong query/extra send');
await p.screenshot({ path: join(out, 'xml-descendant-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'xml-descendant-light.png') });
await p.getByLabel('Response query', { exact: true }).fill('//item[contains(@id,"a")]');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.getByText(/Filter rejected:/).waitFor();
if ((await p.locator('.query-result').count()) || sends !== 1)
  throw Error('Stale result/extra traffic');
fs.writeFileSync(
  join(out, 'xml-results.json'),
  JSON.stringify({
    actualXml: true,
    descendantPredicate: true,
    orderedText: true,
    noQueryTraffic: true,
    rejectedGeneralPredicate: true,
  }),
);
await b.close();
