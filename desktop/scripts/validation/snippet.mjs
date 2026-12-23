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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByTitle('Review cURL snippet', { exact: true }).click();
await p.getByRole('heading', { name: 'Review cURL snippet', exact: true }).waitFor();
const snippet = await p.getByLabel('Review JSON').inputValue();
if (!snippet.startsWith('curl') || snippet.includes('{{BASE_URL}}'))
  throw Error('unexpected snippet');
await p.screenshot({ path: join(output, 'snippet-review.png'), fullPage: true });
if (!(await p.locator('.statusbar').innerText()).includes('0 active'))
  throw Error('snippet sent request');
fs.writeFileSync(
  join(output, 'snippet-results.json'),
  JSON.stringify({ reviewOnly: true, noSend: true, redacted: true }),
);
await b.close();
