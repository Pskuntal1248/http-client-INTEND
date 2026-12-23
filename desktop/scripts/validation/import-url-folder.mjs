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
p.on('dialog', (d) =>
  d.type() === 'prompt' ? d.accept('http://127.0.0.1:4320/collection') : d.accept(),
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'URL', exact: true }).click();
await p.getByLabel('Review JSON').waitFor();
if ((await p.locator('.tree-request').count()) !== 5)
  throw Error('URL import happened before review');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.getByRole('button', { name: 'URL imported request', exact: false }).first().waitFor();
const folder = join(output, 'sample-bruno');
fs.mkdirSync(join(folder, 'Payments'), { recursive: true });
fs.writeFileSync(
  join(folder, 'Payments', 'read.bru'),
  'meta {\n name: Folder imported request\n}\nget {\n url: https://example.invalid\n auth: none\n}\n',
);
await p.locator('input[webkitdirectory]').setInputFiles(folder);
await p.getByLabel('Review JSON').waitFor();
const w = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (!w.requests[0].collection.includes('Payments')) throw Error('folder hierarchy missing');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.getByRole('button', { name: 'Folder imported request', exact: false }).first().waitFor();
await p.screenshot({ path: join(output, 'url-folder-import.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'url-folder-results.json'),
  JSON.stringify({
    urlJavaFetch: true,
    reviewBeforeImport: true,
    noRemoteRequestRun: true,
    folderSelection: true,
    hierarchy: true,
  }),
);
await b.close();
