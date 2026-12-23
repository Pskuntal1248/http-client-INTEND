import { chromium } from 'playwright-core';
import { join } from 'node:path';
import { writeFileSync, readFileSync } from 'node:fs';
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
// Save folder values at A/B for the selected request.
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
await p.locator('details.transport-options').evaluate((e) => (e.open = true));
await p.locator('details.transport-options').evaluate((e) => (e.open = true));
await p.getByText('Saved folder variables', { exact: true }).click();
await p.getByLabel('Folder variable review').fill('[{"key":"name","value":"child"}]');
p.once('dialog', (d) => d.accept());
await p.getByRole('button', { name: 'Save reviewed folder values', exact: true }).click();
await p.getByText('Saved folder record changed. No requests sent.', { exact: true }).waitFor();
// Replace project records with A, A/B and an unrelated Standalone record.
await p.getByText('Transfer project folder values', { exact: true }).click();
await p.getByRole('button', { name: 'Load project folder snapshot', exact: true }).click();
await p.getByText('Project folder snapshot loaded for review.', { exact: false }).waitFor();
await p.getByLabel('Project folder snapshot').fill(
  JSON.stringify({
    format: 'intend-folder-values-v1',
    records: {
      A: [{ key: 'name', value: 'root' }],
      'A/B': [{ key: 'name', value: 'child' }],
      Standalone: [{ key: 'marker', value: 'kept' }],
    },
  }),
);
await p.getByRole('button', { name: 'Review folder snapshot replacement', exact: true }).click();
await p
  .getByText(
    'Replacement reviewed. Confirm below to replace saved project folder values. Nothing changed yet.',
    { exact: true },
  )
  .waitFor();
p.once('dialog', (d) => d.accept());
await p
  .getByRole('button', { name: 'Replace reviewed project folder values', exact: true })
  .click();
await p.getByText('Reviewed folder snapshot imported.', { exact: false }).waitFor();
if (sends) throw Error('implicit send');
// Rename collection A to D and save; saved values follow after review.
await p.getByRole('button', { name: 'Actions for A', exact: true }).click();
await p.getByRole('menuitem', { name: 'Rename collection' }).click();
await p.getByRole('dialog', { name: 'Rename collection' }).getByLabel('Collection name').fill('D');
await p
  .getByRole('dialog', { name: 'Rename collection' })
  .getByRole('button', { name: 'Rename collection' })
  .click();
await p
  .getByText('Collection renamed. Select Save changes to keep the new name.', { exact: true })
  .waitFor();
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.getByText('Move saved folder values too?', { exact: true }).waitFor();
const moveText = await p.locator('.modal').textContent();
if (!moveText?.includes('2 saved records'))
  throw Error('move count: ' + String(moveText).slice(0, 400));
if (
  !JSON.parse(await p.getByLabel('Collection folder values result review').inputValue()).records[
    'D/B'
  ]
)
  throw Error('move result');
await p.screenshot({ path: join(out, 'folder-lifecycle-move-review.png') });
await p.getByRole('button', { name: 'Apply saved-value change', exact: true }).click();
await p
  .getByText('Saved folder values now follow the collection change.', { exact: false })
  .waitFor();
if (sends) throw Error('move sent');
// Moved values apply to the renamed request on an explicit send.
await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
await p.locator('details.transport-options').evaluate((e) => (e.open = true));
await p.locator('details.transport-options').evaluate((e) => (e.open = true));
await p.getByText('Saved folder variables', { exact: true }).click();
await p.getByRole('button', { name: 'Inspect inherited folder values', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="Inherited folder values"]')?.value.includes('child'),
);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('name=child'),
);
if (sends !== 1) throw Error('send count');
// Export optionally carries saved folder values.
await p.locator('.collection-import-options').evaluate((e) => (e.open = true));
await p.getByRole('button', { name: 'Export', exact: true }).click();
await p.getByText('Include saved folder values', { exact: false }).click();
await p
  .getByRole('dialog')
  .getByText('Saved folder values added to the export review.', { exact: false })
  .waitFor();
const exported = await p.getByLabel('Review JSON').inputValue();
if (!exported.includes('"folderValues"') || !exported.includes('"Standalone"'))
  throw Error('export missing records');
await p.screenshot({ path: join(out, 'folder-lifecycle-export.png') });
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
// Import a reviewed merge: one added, one replaced, two unchanged, unrelated kept.
const doc = JSON.parse(exported);
doc.requests = [];
doc.folderValues['D/B'] = [{ key: 'name', value: 'imported' }];
doc.folderValues['New Folder'] = [{ key: 'fresh', value: 'yes' }];
writeFileSync(join(out, 'incoming.json'), JSON.stringify(doc, null, 2));
await p.locator('input[accept=".json,.yaml,.yml,.bru,.har,.zip"]').setInputFiles({
  name: 'incoming.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(doc, null, 2)),
});
await p.getByText('Review import', { exact: true }).waitFor();
if (!(await p.locator('.modal').innerText()).includes('4 saved folder value records'))
  throw Error('import count');
await p.getByRole('button', { name: 'Review folder values merge', exact: true }).click();
await p.getByText('1 to add, 1 to replace, 2 unchanged', { exact: false }).waitFor();
await p.screenshot({ path: join(out, 'folder-lifecycle-import-review.png') });
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p
  .getByText('Saved folder values applied now: 1 added, 1 replaced, 2 unchanged', { exact: false })
  .waitFor();
// Imported and moved values persist; unrelated record retained.
await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
await p.locator('details.transport-options').evaluate((e) => (e.open = true));
if (
  !(await p
    .getByRole('button', { name: 'Load exact folder values', exact: true })
    .isVisible()
    .catch(() => false))
) {
  await p.getByText('Saved folder variables', { exact: true }).click();
}
await p.getByRole('button', { name: 'Load exact folder values', exact: true }).click();
await p.getByText('Exact folder values loaded for review,not saved.', { exact: true }).waitFor();
if (JSON.parse(await p.getByLabel('Folder variable review').inputValue())[0].value !== 'imported')
  throw Error('merged value');
if (
  !(await p
    .getByRole('button', { name: 'Load project folder snapshot', exact: true })
    .isVisible()
    .catch(() => false))
)
  await p.getByText('Transfer project folder values', { exact: true }).click();
await p.getByRole('button', { name: 'Load project folder snapshot', exact: true }).click();
await p.getByText('Project folder snapshot loaded for review.', { exact: false }).waitFor();
const kept = await p.getByLabel('Project folder snapshot').inputValue();
if (!kept.includes('Standalone') || !kept.includes('New Folder')) throw Error('kept records');
// Deleting the collection offers reviewed deletion of its saved records.
await p.getByRole('button', { name: 'Actions for D', exact: true }).click();
await p.getByRole('menuitem', { name: 'Delete collection' }).click();
await p
  .getByRole('dialog', { name: 'Delete collection?' })
  .getByRole('button', { name: 'Delete collection' })
  .click();
await p
  .getByText('Collection removed. Select Save changes to make the removal permanent.', {
    exact: true,
  })
  .waitFor();
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.getByText('Delete saved folder values too?', { exact: true }).waitFor();
if (!((await p.locator('.modal-backdrop').textContent()) || '').includes('2 saved records'))
  throw Error('delete count');
await p.screenshot({ path: join(out, 'folder-lifecycle-delete-review.png') });
await p.getByRole('button', { name: 'Apply saved-value change', exact: true }).click();
await p
  .getByText('Saved folder values now follow the collection change.', { exact: false })
  .waitFor();
if (sends !== 1) throw Error('extra sends');
await p.reload();
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
const persisted = JSON.parse(readFileSync(join(out, 'data/workspace-v3.json'), 'utf8'));
if (
  persisted.requests.some((r) => r.collection === 'D' || r.collection.startsWith('D/')) ||
  persisted.requests.length !== 3
)
  throw Error('Deleted subtree did not persist or unrelated requests changed');
console.log('folder lifecycle fixture passed');
await b.close();
