import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByTitle('Settings', { exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Extensions', exact: true })
  .click();
await p.getByText('Workspace assertion packs', { exact: true }).click();
const pack = {
  version: 1,
  name: 'Shared200',
  assertions: [{ target: 'status', operator: 'equals', expected: '200' }],
};
await p.getByLabel('Workspace pack definitions').fill(JSON.stringify([pack]));
await p.getByRole('button', { name: 'Review workspace packs', exact: true }).click();
await p.getByLabel('Workspace packs replacement').waitFor();
await p.getByRole('button', { name: 'Apply reviewed workspace packs', exact: true }).click();
if (sends) throw Error('Implicit send');
await p.getByRole('button', { name: 'Close dialog', exact: true }).click();
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('Workspace saved locally'),
);
await p.reload();
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: /Tests/ }).click();
await p.getByText('Data-only assertion extension pack', { exact: true }).click();
await p.getByLabel('Workspace assertion pack').selectOption('Shared200');
const before = await p.locator('.assertions > div').count();
await p.getByRole('button', { name: 'Review pack additions', exact: true }).click();
await p.getByLabel('Assertion pack before and after').waitFor();
if ((await p.locator('.assertions > div').count()) !== before || sends)
  throw Error('Review applied');
await p
  .getByRole('button', { name: 'Append reviewed pack assertions', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'workspace-pack-review.png') });
await p.getByRole('button', { name: 'Append reviewed pack assertions', exact: true }).click();
if ((await p.locator('.assertions > div').count()) !== before + 1) throw Error('Append failed');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('Workspace saved locally'),
);
const saved = JSON.parse(fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8'));
if (
  saved.extensionPacks[0].name !== 'Shared200' ||
  saved.requests[0].assertions.length !== before + 1 ||
  sends !== 1
)
  throw Error('Save wrong');
await p.locator('.collection-import-options').evaluate((e) => (e.open = true));
await p.getByRole('button', { name: 'Export', exact: true }).click();
await p.getByRole('heading', { name: 'Review export', exact: true }).waitFor();
const exported = JSON.parse(await p.getByLabel('Review JSON').inputValue());
if (exported.extensionPacks[0].name !== 'Shared200') throw Error('Export missing');
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
const incoming = {
  ...exported,
  requests: [],
  extensionPacks: [{ ...pack, name: 'ImportedChecks' }],
};
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'pack-workspace.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(incoming)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
if (!JSON.parse(await p.getByLabel('Review JSON').inputValue()).extensionPacks?.length)
  throw Error('Import dropped packs');
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor({ state: 'hidden' });
await p.getByLabel('Workspace assertion pack').selectOption('ImportedChecks');
if (
  !JSON.parse(await p.getByLabel('Assertion extension pack').inputValue()).name.includes(
    'ImportedChecks',
  )
)
  throw Error('Imported pack unavailable');
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/projects');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.screenshot({ path: join(out, 'workspace-pack-tested.png') });
await b.close();
