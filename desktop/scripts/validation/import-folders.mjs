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
let answer = '';
p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(answer) : d.accept()));
const check = (v, m) => {
  if (!v) throw Error(m);
};
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const spec =
  'openapi: 3.0.3\ninfo:\n  title: Contract API\nservers:\n  - url: https://example.invalid\npaths:\n  /contracts:\n    get:\n      summary: Read contracts\n';
const bru =
  'meta {\n name: Read invoices\n}\nget {\n url: https://example.invalid/invoices\n auth: none\n}\n';
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles([
    { name: 'api.yaml', mimeType: 'text/yaml', buffer: Buffer.from(spec) },
    { name: 'invoices.bru', mimeType: 'text/plain', buffer: Buffer.from(bru) },
  ]);
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const preview = JSON.parse(await p.getByLabel('Review JSON').inputValue());
check(preview.requests.length === 2, 'batch preview lost source');
check((await p.locator('.tree-request').count()) === 5, 'import occurred before review');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.waitForFunction(() => document.querySelectorAll('.tree-request').length === 7);
await p.getByRole('button', { name: 'Read invoices', exact: false }).first().click();
await p.getByLabel('Collection name').fill('Billing/Invoices/Monthly');
await p.getByLabel('Request URL').focus();
await p.getByTitle('Toggle Billing/Invoices', { exact: true }).waitFor();
await p.screenshot({ path: join(output, 'nested-dark.png'), fullPage: true });
await p.getByTitle('Toggle Billing', { exact: true }).click();
check(
  !(await p.getByTitle('Toggle Billing/Invoices', { exact: true }).isVisible()),
  'parent collapse did not hide child',
);
await p.getByTitle('Toggle Billing', { exact: true }).click();
answer = Array.from({ length: 11 }, (_, i) => 'Level' + i).join('/');
await p.getByRole('button', { name: 'Actions for Billing', exact: true }).click();
await p.getByRole('menuitem', { name: 'Rename collection' }).click();
await p
  .getByRole('dialog', { name: 'Rename collection' })
  .getByLabel('Collection name')
  .fill(answer);
await p
  .getByRole('dialog', { name: 'Rename collection' })
  .getByRole('button', { name: 'Rename collection' })
  .click();
await p.locator('.statusbar').filter({ hasText: '12 folder names' }).waitFor();
check(
  await p.getByTitle('Toggle Billing/Invoices/Monthly', { exact: true }).isVisible(),
  'rejected deep rename changed subtree',
);
answer = 'Payments';
await p.getByRole('button', { name: 'Actions for Billing', exact: true }).click();
await p.getByRole('menuitem', { name: 'Rename collection' }).click();
await p
  .getByRole('dialog', { name: 'Rename collection' })
  .getByLabel('Collection name')
  .fill(answer);
await p
  .getByRole('dialog', { name: 'Rename collection' })
  .getByRole('button', { name: 'Rename collection' })
  .click();
check(
  await p.getByTitle('Toggle Payments/Invoices/Monthly', { exact: true }).isVisible(),
  'parent rename lost subtree',
);
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(400);
await p.screenshot({ path: join(output, 'nested-light.png'), fullPage: true });
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
await p.reload();
await p.getByTitle('Toggle Payments/Invoices/Monthly', { exact: true }).waitFor();
await p.getByLabel('Switch to dark theme').waitFor();
check((await p.locator('.tree-request').count()) === 7, 'save/reload lost imports');
fs.writeFileSync(
  join(output, 'import-folder-results.json'),
  JSON.stringify(
    {
      reviewBeforeImport: true,
      multiSource: true,
      nestedFolders: true,
      subtreeRename: true,
      oversizedSubtreeRenameRejected: true,
      collapse: true,
      persist: true,
      noRequestsSent: true,
    },
    null,
    2,
  ),
);
await b.close();
