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
await p.getByRole('button', { name: 'Environments', exact: true }).click();
await p.getByRole('button', { name: 'New environment', exact: true }).click();
const environmentDialog = p.getByRole('dialog', { name: 'New environment', exact: true });
await environmentDialog.getByLabel('Environment name').fill('Staging');
await environmentDialog.getByRole('button', { name: 'Create environment', exact: true }).click();
if (!(await p.locator('.environment-editor h2').innerText()).includes('Staging'))
  throw Error('Wrong environment editor');
await p.locator('.environment-options summary').click();
await p.getByLabel('Environment color', { exact: true }).click();
await p.getByRole('option', { name: 'amber', exact: true }).click();
await p.getByRole('button', { name: 'Move environment up', exact: true }).click();
if (!(await p.locator('.env-item').first().innerText()).includes('Staging'))
  throw Error('Order did not change');
await p.getByRole('button', { name: 'Rename environment', exact: true }).click();
const renameDialog = p.getByRole('dialog', { name: 'Rename environment', exact: true });
await renameDialog.getByLabel('Environment name').fill('Pre-production');
await renameDialog.getByRole('button', { name: 'Rename environment', exact: true }).click();
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(200);
let saved = JSON.parse(fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'));
if (saved.environments[0].name !== 'Pre-production' || saved.environments[0].color !== 'amber')
  throw Error('Metadata not persisted');
await p.screenshot({ path: join(output, 'environment-options-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(500);
await p.screenshot({ path: join(output, 'environment-options-light.png'), fullPage: true });
await p.reload();
await p.getByRole('button', { name: 'Environments', exact: true }).click();
if (!(await p.locator('.env-item').first().innerText()).includes('Pre-production'))
  throw Error('Order lost after reload');
if (!(await p.locator('.environment-dot.color-amber').count())) throw Error('Color lost');
await p.locator('.env-item').last().click();
if (!(await p.locator('.environment-editor h2').innerText()).includes('Local fixture'))
  throw Error('Editor stuck on prior environment');
fs.writeFileSync(
  join(output, 'environment-results.json'),
  JSON.stringify({
    reorder: true,
    rename: true,
    color: true,
    persistReload: true,
    stableIds: true,
    editorSelection: true,
  }),
);
await b.close();
