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
for (const [args, body, type] of [
  [
    `--data-urlencode 'q=雪 +&=' --data-urlencode '=a b'`,
    'q=%E9%9B%AA%20%2B%26%3D&a%20b',
    'application/x-www-form-urlencoded',
  ],
  [`-d 'a=1' -d 'b=two'`, 'a=1&b=two', 'application/x-www-form-urlencoded'],
  [`--json '{"a":' --json '1}'`, '{"a":1}', 'application/json'],
]) {
  await p.locator('.sidebar-buttons').getByRole('button', { name: 'cURL', exact: true }).click();
  await p.getByLabel('Review JSON').fill('curl http://127.0.0.1:4320/echo-data ' + args);
  await p.getByRole('button', { name: 'Import into editor', exact: true }).click();
  await p.getByRole('button', { name: 'Send', exact: true }).click();
  await p.waitForFunction(() =>
    document.querySelector('.response-heading')?.textContent?.includes('complete'),
  );
  const result = JSON.parse(await p.locator('.code-preview pre').innerText());
  if (result.body !== body || result.type !== type) throw Error(JSON.stringify(result));
  if (type === 'application/json' && result.accept !== 'application/json')
    throw Error('JSON accept missing');
}
await p.locator('.sidebar-buttons').getByRole('button', { name: 'cURL', exact: true }).click();
await p.getByLabel('Review JSON').fill('curl https://example.invalid --json @private');
await p.getByRole('button', { name: 'Import into editor', exact: true }).click();
await p.locator('.modal-feedback').filter({ hasText: 'file reads' }).waitFor();
await p.screenshot({ path: join(output, 'curl-rejection-visible.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'curl-data-results.json'),
  JSON.stringify({
    repeatedData: true,
    jsonFragments: true,
    headers: true,
    fileReadRejected: true,
  }),
);
await b.close();
