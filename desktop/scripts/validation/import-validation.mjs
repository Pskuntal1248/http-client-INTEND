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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const original = JSON.parse(fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'));
for (const patch of [
  { notes: { invalid: 'shape' } },
  { environmentId: 0 },
  { name: 'x'.repeat(501) },
  { operationName: 7 },
  { assertions: [{ target: 'status', operator: 'equals', expected: '200', extra: 'unsupported' }] },
]) {
  const doc = structuredClone(original);
  doc.requests = [{ ...doc.requests[0], id: 'invalid-source', ...patch }];
  await p
    .locator('input[type=file]:not([webkitdirectory])')
    .first()
    .setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(doc)),
    });
  await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
  await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
  await p.locator('.modal-feedback').filter({ hasText: 'Import rejected' }).waitFor();
  if ((await p.locator('.tree-request').count()) !== 5)
    throw Error('Invalid import mutated editor');
  await p.getByRole('button', { name: 'Cancel', exact: true }).click();
}
if (
  JSON.stringify(JSON.parse(fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'))) !==
  JSON.stringify(original)
)
  throw Error('Invalid import changed disk');
fs.writeFileSync(
  join(output, 'import-validation-results.json'),
  JSON.stringify({
    metadataBounds: true,
    optionalType: true,
    unknownAssertionField: true,
    noEditorMutation: true,
    noDiskMutation: true,
  }),
);
await b.close();
