import { chromium } from 'playwright-core';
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
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Create a project', exact: false }).first().click();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByText('Saved folder variables', { exact: true }).click();
await p.getByLabel('Folder variable review').fill('[{"key":"name","value":"parent"}]');
p.once('dialog', (d) => d.dismiss());
await p.getByRole('button', { name: 'Save reviewed folder values', exact: true }).click();
p.once('dialog', (d) => d.accept());
await p.getByRole('button', { name: 'Save reviewed folder values', exact: true }).click();
await p.getByText('Saved folder record changed. No requests sent.', { exact: true }).waitFor();
if (sends) throw Error('Implicitsend');
await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
await p.getByText('Saved folder variables', { exact: true }).click();
await p.getByRole('button', { name: 'Inspect inherited folder values', exact: true }).click();
await p.getByLabel('Inherited folder values').waitFor();
if (JSON.parse(await p.getByLabel('Inherited folder values').inputValue()).name !== 'parent')
  throw Error('Ancestorwrong');
await p.getByLabel('Folder variable review').fill('[{"key":"name","value":"child"}]');
p.once('dialog', (d) => d.accept());
await p.getByRole('button', { name: 'Save reviewed folder values', exact: true }).click();
await p.getByText('Saved folder record changed. No requests sent.', { exact: true }).waitFor();
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByText('Saved folder variables', { exact: true }).click();
await p.getByRole('button', { name: 'Load exact folder values', exact: true }).click();
await p.getByText('Exact folder values loaded for review,not saved.', { exact: true }).waitFor();
if (
  JSON.parse(await p.getByLabel('Folder variable review').inputValue())[0].value !== 'child' ||
  sends
)
  throw Error('Persist/loadsend');
await p.getByLabel('Folder variable review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'folder-variable-review.png') });
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
if (!(await p.locator('.response-view').innerText()).includes('name=child'))
  throw Error('Childnotonwire');
p.once('dialog', (d) => d.accept());
await p.getByRole('button', { name: 'Delete exact folder values', exact: true }).click();
await p.getByText('Saved folder record changed. No requests sent.', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('name=parent'),
);
if (sends !== 2) throw Error('Extrasends');
await p.screenshot({ path: join(out, 'folder-variable-parent-wire.png') });
await p.getByLabel('Folder variable review').fill('[{"key":"name","value":"moved-child"}]');
p.once('dialog', (d) => d.accept());
await p.getByRole('button', { name: 'Save reviewed folder values', exact: true }).click();
await p.getByText('Saved folder record changed. No requests sent.', { exact: true }).waitFor();
await p.getByText('Manage saved folder subtree', { exact: true }).click();
await p.getByLabel('Destination saved folder path').fill('D');
await p.getByRole('button', { name: 'Review saved subtree move', exact: true }).click();
await p.getByLabel('Saved subtree result review').waitFor();
if (!JSON.parse(await p.getByLabel('Saved subtree result review').inputValue()).records.D)
  throw Error('Missing destination');
p.once('dialog', (d) => d.dismiss());
await p.getByRole('button', { name: 'Apply reviewed saved subtree change', exact: true }).click();
await p
  .getByRole('button', { name: 'Apply reviewed saved subtree change', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'folder-subtree-move-review.png') });
p.once('dialog', (d) => d.accept());
await p.getByRole('button', { name: 'Apply reviewed saved subtree change', exact: true }).click();
await p
  .getByText(
    'Reviewed saved subtree change applied. Reload values to inspect. Requests unchanged; nothing sent.',
    { exact: true },
  )
  .waitFor();
if (sends !== 2) throw Error('Move sent');
await p.getByLabel('Collection name').fill('D');
await p.getByText('Saved folder variables', { exact: true }).click();
await p.getByRole('button', { name: 'Inspect inherited folder values', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="Inherited folder values"]')?.value.includes('moved-child'),
);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('name=moved-child'),
);
await p.getByText('Manage saved folder subtree', { exact: true }).click();
await p.getByRole('button', { name: 'Review saved subtree deletion', exact: true }).click();
await p.getByLabel('Saved subtree result review').waitFor();
p.once('dialog', (d) => d.accept());
await p.getByRole('button', { name: 'Apply reviewed saved subtree change', exact: true }).click();
await p
  .getByText(
    'Reviewed saved subtree change applied. Reload values to inspect. Requests unchanged; nothing sent.',
    { exact: true },
  )
  .waitFor();
await p.getByRole('button', { name: 'Inspect inherited folder values', exact: true }).click();
await p.waitForFunction(
  () => document.querySelector('[aria-label="Inherited folder values"]')?.value === '{}',
);
if (sends !== 3) throw Error('Delete sent');
await p.getByLabel('Collection name').fill('A/B');
await p.getByText('Saved folder variables', { exact: true }).click();
await p.getByRole('button', { name: 'Inspect inherited folder values', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="Inherited folder values"]')?.value.includes('parent'),
);
await p.getByLabel('Inherited folder values').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'folder-subtree-parent-preserved.png') });
await b.close();
