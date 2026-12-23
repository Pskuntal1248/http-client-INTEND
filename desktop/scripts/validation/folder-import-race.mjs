import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript((t) => {
  sessionStorage.setItem('intend-dev-token', t);
  const original = File.prototype.text;
  File.prototype.text = async function () {
    if (this.name === 'delayed.json') await new Promise((r) => setTimeout(r, 1300));
    return original.call(this);
  };
}, process.env.INTEND_DEV_TOKEN);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p.getByRole('button', { name: 'Save settings', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Workspace saved locally'),
);
const original = JSON.parse(fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'));
const source = {
  info: {
    name: 'Race source',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  item: [
    { name: 'Late folder import', request: { method: 'GET', url: 'https://example.invalid' } },
  ],
};
const folder = join(output, 'folder');
fs.mkdirSync(folder);
fs.writeFileSync(join(folder, 'delayed.json'), JSON.stringify(source));
await p.locator('input[webkitdirectory]').setInputFiles(folder);
await p.getByRole('button', { name: 'INTEND Development LOCAL PROJECT', exact: true }).click();
await p.getByRole('button', { name: 'Manage projects', exact: true }).click();
await p.getByLabel('New project name').fill('Race destination');
await p.getByRole('button', { name: 'Create local project', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.workspace-bar')?.textContent?.includes('Race destination'),
);
await p.waitForTimeout(1600);
if (await p.getByRole('heading', { name: 'Review import', exact: true }).count())
  throw Error('Stale folder import opened in other project');
if ((await p.locator('.tree-request').allTextContents()).some((x) => x.includes('Late folder')))
  throw Error('Cross-project import applied');
const saved = JSON.parse(fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'));
if (JSON.stringify(saved) !== JSON.stringify(original)) throw Error('Original workspace changed');
fs.writeFileSync(
  join(output, 'folder-race-results.json'),
  JSON.stringify({ delayedFileRead: true, staleReviewBlocked: true, noCrossProjectMutation: true }),
);
await b.close();
