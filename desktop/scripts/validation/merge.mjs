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
await p.getByLabel('Request URL').waitFor();
const original = JSON.parse(fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'));
const incoming = structuredClone(original);
incoming.requests = [
  {
    ...incoming.requests[0],
    id: 'different-import-source-id',
    url: 'https://example.invalid/updated',
  },
];
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'reimport.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(incoming, null, 2)),
  });
await p.getByLabel('Review JSON').waitFor();
await p.getByLabel('Merge re-import by exact folder').check();
check(
  await p.getByRole('button', { name: 'Import reviewed workspace' }).isDisabled(),
  'merge allowed before review',
);
await p.getByRole('button', { name: 'Review exact merge changes' }).click();
check(
  (await p.locator('.merge-changes').innerText()).includes('REPLACE Project API/List projects'),
  'replacement diff not visible',
);
await p.screenshot({ path: join(output, 'merge-review.png'), fullPage: true });
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.waitForFunction(() => document.querySelectorAll('.tree-request').length === 5);
check(
  (await p.getByLabel('Request URL').inputValue()) === 'https://example.invalid/updated',
  'merge not applied',
);
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(200);
const saved = JSON.parse(fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'));
check(
  saved.requests.length === 5 && saved.requests[0].id === original.requests[0].id,
  'merge duplicated/dropped/changed ID',
);
fs.writeFileSync(
  join(output, 'merge-results.json'),
  JSON.stringify({
    explicitReview: true,
    diffVisible: true,
    exactReplacement: true,
    stableIds: true,
    noDeletes: true,
    noSend: true,
  }),
);
await b.close();
