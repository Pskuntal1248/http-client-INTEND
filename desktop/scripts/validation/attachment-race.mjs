import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript((t) => {
  sessionStorage.setItem('intend-dev-token', t);
  const original = File.prototype.arrayBuffer;
  File.prototype.arrayBuffer = async function () {
    if (this.name === 'delayed.txt') await new Promise((r) => setTimeout(r, 1200));
    return original.call(this);
  };
}, process.env.INTEND_DEV_TOKEN);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Create a project', exact: false }).first().click();
await p
  .getByRole('tablist', { name: 'Request editor', exact: true })
  .getByRole('tab', { name: 'Body', exact: true })
  .click();
const upload = () => p.locator('.upload-controls input[type=file]');
const file = { name: 'delayed.txt', mimeType: 'text/plain', buffer: Buffer.from('fixture-data') };
await upload().setInputFiles(file);
await p.getByLabel('Request body').fill('changed during read');
await p.waitForTimeout(1400);
if (await p.getByTitle('Remove attachment', { exact: true }).count())
  throw Error('Late attachment overwrote edit');
await upload().setInputFiles({
  name: 'current.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('current'),
});
await p.getByTitle('Remove attachment', { exact: true }).waitFor();
await upload().setInputFiles(file);
await p.getByTitle('Remove attachment', { exact: true }).click();
await p.waitForTimeout(1400);
if (await p.getByTitle('Remove attachment', { exact: true }).count())
  throw Error('Late attachment resurrected removal');
await upload().setInputFiles(file);
await p.getByRole('button', { name: 'INTEND Development LOCAL PROJECT', exact: true }).click();
await p.getByRole('button', { name: 'Manage projects', exact: true }).click();
await p.getByLabel('New project name').fill('Attachment destination');
await p.getByRole('button', { name: 'Create local project', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.workspace-bar')?.textContent?.includes('Attachment destination'),
);
await p.waitForTimeout(1400);
await p.getByRole('button', { name: 'New request', exact: false }).first().click();
await p
  .getByRole('tablist', { name: 'Request editor', exact: true })
  .getByRole('tab', { name: 'Body', exact: true })
  .click();
if (await p.getByTitle('Remove attachment', { exact: true }).count())
  throw Error('Cross-project attachment');
await p.screenshot({ path: join(output, 'attachment-project-isolation.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'attachment-race-results.json'),
  JSON.stringify({
    lateEditDiscarded: true,
    removalNotResurrected: true,
    normalAttach: true,
    projectDiscard: true,
  }),
);
await b.close();
