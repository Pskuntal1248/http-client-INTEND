import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.tree-request').filter({ hasText: 'Create a project' }).click();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/echo-data');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.getByLabel('HTTP body mode').click();
await p.getByRole('option', { name: 'Multipart fields + one file', exact: true }).click();
const form = p.locator('.form-body');
for (const [key, value] of [
  ['name', 'snow 雪 +&'],
  ['name', 'second'],
  ['password', 'fixture-secret'],
]) {
  await form.getByRole('button', { name: 'Add row', exact: true }).click();
  const row = form.locator('.pair-row').last();
  await row.getByLabel('Key', { exact: true }).fill(key);
  await row.getByLabel('Value', { exact: true }).fill(value);
}
await p.locator('.upload-controls input[type=file]').setInputFiles({
  name: 'fixture.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('fixture-file-content'),
});
await p.getByLabel('Multipart file field').fill('attachment');
await p.locator('.request-editor').evaluate((el) => (el.scrollTop = 0));
await p.screenshot({ path: join(out, 'multipart-editor.png') });
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.locator('.response-view').filter({ hasText: 'multipart/form-data' }).waitFor();
await p.waitForTimeout(600);
const text = await p.locator('.response-view').innerText();
if (
  !text.includes('fixture-file-content') ||
  !text.includes('attachment') ||
  !text.includes('fixture-secret') ||
  !text.includes('snow 雪 +&') ||
  !text.includes('multipart/form-data')
)
  throw Error('Wire form mismatch ' + text);
await p.keyboard.press('Control+s');
await p.waitForTimeout(200);
const saved = fs.readFileSync(join(out, 'data', 'workspace-v3.json'), 'utf8');
if (saved.includes('fixture-secret') || saved.includes('fixture-file-content'))
  throw Error('Form secret persisted');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.locator('.tree-request').filter({ hasText: 'Create a project' }).click();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
if (
  (await p.locator('.form-body .pair-row').count()) !== 3 ||
  (await p
    .locator('.form-body .pair-row')
    .last()
    .getByLabel('Value', { exact: true })
    .inputValue()) !== ''
)
  throw Error('Form reload mismatch');
await b.close();
