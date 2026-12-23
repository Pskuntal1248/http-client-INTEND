import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript((t) => {
  sessionStorage.setItem('intend-dev-token', t);
  const original = File.prototype.arrayBuffer;
  File.prototype.arrayBuffer = async function () {
    if (this.name === 'delayed.protoset') await new Promise((r) => setTimeout(r, 1200));
    return original.call(this);
  };
}, process.env.INTEND_DEV_TOKEN);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Protocol', { exact: true }).click();
await p.getByRole('option', { name: 'gRPC', exact: true }).click();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
const upload = () => p.getByLabel('gRPC descriptor set file'),
  file = {
    name: 'delayed.protoset',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('delayed'),
  };
await upload().setInputFiles(file);
await p.getByLabel('Request body').fill('{"message":{"text":"new edit"}}');
await p.waitForTimeout(1400);
if ((await p.getByLabel('Request body').inputValue()).includes('descriptorSet'))
  throw Error('Late descriptor overwrote body edit');
await upload().setInputFiles(file);
await upload().setInputFiles({
  name: 'current.protoset',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from('current'),
});
await p.waitForTimeout(1400);
if (
  JSON.parse(await p.getByLabel('Request body').inputValue()).descriptorSet !==
  Buffer.from('current').toString('base64')
)
  throw Error('Older descriptor replaced newer file');
await upload().setInputFiles(file);
await p.getByRole('button', { name: 'Create a project', exact: false }).first().click();
await p.waitForTimeout(1400);
if ((await p.getByLabel('Request body').inputValue()).includes('ZGVsYXllZA=='))
  throw Error('Late descriptor crossed request selection');
await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
await upload().setInputFiles(file);
await p.getByRole('button', { name: 'INTEND Development LOCAL PROJECT', exact: true }).click();
await p.getByRole('button', { name: 'Manage projects', exact: true }).click();
await p.getByLabel('New project name').fill('Descriptor destination');
await p.getByRole('button', { name: 'Create local project', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.workspace-bar')?.textContent?.includes('Descriptor destination'),
);
await p.waitForTimeout(1400);
await p.getByRole('button', { name: 'New request', exact: false }).first().click();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
if ((await p.getByLabel('Request body').inputValue()).includes('descriptorSet'))
  throw Error('Descriptor crossed project');
fs.writeFileSync(
  join(output, 'grpc-descriptor-race-results.json'),
  JSON.stringify({
    editDiscard: true,
    newerFileWins: true,
    selectionDiscard: true,
    projectDiscard: true,
  }),
);
await b.close();
