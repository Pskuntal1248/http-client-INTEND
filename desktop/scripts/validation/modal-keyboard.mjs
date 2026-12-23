import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
const opener = p.getByRole('button', { name: 'Settings', exact: true });
await opener.click();
await p.getByRole('dialog', { name: 'Settings', exact: true }).waitFor();
await p.waitForFunction(() => document.activeElement?.getAttribute('title') === 'Close dialog');
await p.keyboard.press('Shift+Tab');
if (
  await p
    .getByRole('button', { name: 'Save settings', exact: true })
    .evaluate((el) => el !== document.activeElement)
)
  throw Error('Reverse wrap failed');
await p.keyboard.press('Tab');
if (
  await p
    .getByTitle('Close dialog', { exact: true })
    .evaluate((el) => el !== document.activeElement)
)
  throw Error('Forward wrap failed');
await p.keyboard.press('Escape');
if (await p.getByRole('dialog').count()) throw Error('Escape failed');
if (await opener.evaluate((el) => el !== document.activeElement)) throw Error('Focus not restored');
const importOpener = p.getByRole('button', { name: 'Import', exact: true });
await importOpener.click();
const importDialog = p.getByRole('dialog', { name: 'Import into workspace', exact: true });
await importDialog.getByRole('button', { name: /^Paste cURL/ }).click();
const command = p.getByRole('textbox', { name: 'cURL command', exact: true });
await command.waitFor();
await p.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'cURL command');
await command.fill('curl https://example.com');
await p.keyboard.press('Tab');
await p.keyboard.press('Tab');
await p.keyboard.press('Tab');
if (!(await p.getByTitle('Close dialog', { exact: true }).evaluate((el) => el === document.activeElement)))
  throw Error('Import dialog wrap failed');
await p.keyboard.press('Escape');
if (!(await importOpener.evaluate((el) => el === document.activeElement)))
  throw Error('Import focus not restored');
fs.writeFileSync(
  join(output, 'modal-keyboard-results.json'),
  JSON.stringify({
    namedDialog: true,
    initialFocus: true,
    tabWrap: true,
    escape: true,
    focusRestore: true,
  }),
);
await b.close();
