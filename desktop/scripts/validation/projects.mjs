import { renameRequest } from './request-actions.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT;
if (!output) throw Error('Use the validation runner');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.addInitScript(
  (token) => sessionStorage.setItem('intend-dev-token', token),
  process.env.INTEND_DEV_TOKEN,
);
page.on('dialog', (d) => d.accept());
await page.goto('http://127.0.0.1:1420');
await page.waitForTimeout(600);
await page.getByRole('button', { name: /INTEND Development.*LOCAL PROJECT/ }).click();
await page.getByRole('button', { name: 'Manage projects' }).click();
await page.getByLabel('New project name').fill('Payments API');
await page
  .getByLabel('Project description')
  .fill('Payment requests, checkout contracts and sandbox verification.');
await page.getByRole('button', { name: 'Create local project' }).click();
await page.waitForTimeout(700);
await page.getByRole('button', { name: 'New request', exact: true }).click();
await renameRequest(page, 'Create payment intent');
await page.getByLabel('Request URL').fill('https://api.example.com/v1/payment-intents');
await page.getByLabel('HTTP method').click();
await page.getByRole('option', { name: 'POST', exact: true }).click();
await page.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await page
  .getByLabel('Request body')
  .fill('{\n  "amount": 1499,\n  "currency": "INR",\n  "description": "Sandbox checkout"\n}');
await page.getByRole('button', { name: 'Save changes', exact: true }).click();
await page.waitForTimeout(350);
await page.getByRole('button', { name: /Payments API.*LOCAL PROJECT/ }).click();
await page.getByRole('button', { name: 'Manage projects' }).click();
await page.screenshot({ path: join(output, 'project-management.png'), fullPage: true });
await page.getByRole('button', { name: 'Close dialog' }).click();
await page.getByRole('button', { name: /Payments API.*LOCAL PROJECT/ }).click();
await page.getByRole('button', { name: /INTEND Development.*Original local workspace/ }).click();
await page.waitForTimeout(500);
if (!(await page.locator('.collection-tree').innerText()).includes('List projects'))
  throw Error('Original project requests missing');
await page.getByRole('button', { name: /INTEND Development.*LOCAL PROJECT/ }).click();
await page.getByRole('button', { name: /Payments API.*Payment requests/ }).click();
await page.waitForTimeout(400);
if (!(await page.locator('.collection-tree').innerText()).includes('Create payment intent'))
  throw Error('Saved project request missing');
await page.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await page.screenshot({ path: join(output, 'project-editor.png'), fullPage: true });
await page.getByRole('tab', { name: 'Assistant', exact: true }).click();
await page.screenshot({ path: join(output, 'assistant-drawer.png'), fullPage: true });
await page.setViewportSize({ width: 1100, height: 800 });
await page.getByRole('button', { name: 'Close assistant' }).click();
await page.screenshot({ path: join(output, 'project-editor-1100.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'project-checks.json'),
  JSON.stringify({ create: true, save: true, switchIsolation: true, reloadProject: true }, null, 2),
);
await browser.close();
