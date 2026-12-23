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
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
if (!(await p.getByText('Saved folder variables', { exact: true }).isVisible())) {
  if (!(await p.getByText('Transport, cookies and folder settings', { exact: true }).isVisible()))
    await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
  await p.getByText('Transport, cookies and folder settings', { exact: true }).click();
}
await p.getByText('Saved folder variables', { exact: true }).click();
await p.getByLabel('Folder variable review').fill('[{"key":"name","value":"parent"}]');
p.once('dialog', (d) => d.dismiss());
await p.getByRole('button', { name: 'Save reviewed folder values', exact: true }).click();
p.once('dialog', (d) => d.accept());
await p.getByRole('button', { name: 'Save reviewed folder values', exact: true }).click();
await p.getByText('Saved folder record changed. No requests sent.', { exact: true }).waitFor();
if (sends) throw Error('Implicitsend');
await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
if (!(await p.getByText('Saved folder variables', { exact: true }).isVisible())) {
  if (!(await p.getByText('Transport, cookies and folder settings', { exact: true }).isVisible()))
    await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
  await p.getByText('Transport, cookies and folder settings', { exact: true }).click();
}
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
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
if (!(await p.getByText('Saved folder variables', { exact: true }).isVisible())) {
  if (!(await p.getByText('Transport, cookies and folder settings', { exact: true }).isVisible()))
    await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
  await p.getByText('Transport, cookies and folder settings', { exact: true }).click();
}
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
await p.getByText('Transfer project folder values', { exact: true }).click();
await p.getByRole('button', { name: 'Load project folder snapshot', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="Project folder snapshot"]')?.value.includes('parent'),
);
const snapshot = await p.getByLabel('Project folder snapshot').inputValue();
if (Object.keys(JSON.parse(snapshot).records).join() !== 'A') throw Error('Unexpected snapshot');
const download = p.waitForEvent('download');
await p.getByRole('button', { name: 'Download reviewed folder snapshot', exact: true }).click();
await (await download).saveAs(join(out, 'folder-values-downloaded.json'));
await p.getByRole('button', { name: 'Review folder snapshot replacement', exact: true }).click();
await p
  .getByRole('button', { name: 'Replace reviewed project folder values', exact: true })
  .waitFor();
p.once('dialog', (d) => d.dismiss());
await p
  .getByRole('button', { name: 'Replace reviewed project folder values', exact: true })
  .click();
await p
  .getByLabel('Project folder snapshot')
  .fill(JSON.stringify({ format: 'intend-folder-values-v1', records: {} }));
await p.getByRole('button', { name: 'Review folder snapshot replacement', exact: true }).click();
p.once('dialog', (d) => d.accept());
await p
  .getByRole('button', { name: 'Replace reviewed project folder values', exact: true })
  .click();
await p
  .getByText(
    'Reviewed folder snapshot imported. Reload exact values to inspect. No requests sent.',
    { exact: true },
  )
  .waitFor();
await p.getByRole('button', { name: 'Inspect inherited folder values', exact: true }).click();
if ((await p.getByLabel('Inherited folder values').inputValue()) !== '{}')
  throw Error('Replacement did not clear');
await p.getByLabel('Project folder snapshot').fill(snapshot);
await p.getByRole('button', { name: 'Review folder snapshot replacement', exact: true }).click();
await p
  .getByRole('button', { name: 'Replace reviewed project folder values', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'folder-snapshot-review.png') });
p.once('dialog', (d) => d.accept());
await p
  .getByRole('button', { name: 'Replace reviewed project folder values', exact: true })
  .click();
await p
  .getByText(
    'Reviewed folder snapshot imported. Reload exact values to inspect. No requests sent.',
    { exact: true },
  )
  .waitFor();
if (sends !== 2) throw Error('Transfer sent network');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
if (!(await p.getByText('Saved folder variables', { exact: true }).isVisible())) {
  if (!(await p.getByText('Transport, cookies and folder settings', { exact: true }).isVisible()))
    await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
  await p.getByText('Transport, cookies and folder settings', { exact: true }).click();
}
await p.getByText('Saved folder variables', { exact: true }).click();
await p.getByRole('button', { name: 'Inspect inherited folder values', exact: true }).click();
await p.getByLabel('Inherited folder values').waitFor();
if (JSON.parse(await p.getByLabel('Inherited folder values').inputValue()).name !== 'parent')
  throw Error('Import did not persist');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('name=parent'),
);
if (sends !== 3) throw Error('Unexpected network');
await p.getByLabel('Inherited folder values').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'folder-snapshot-restored-wire.png') });
await b.close();
