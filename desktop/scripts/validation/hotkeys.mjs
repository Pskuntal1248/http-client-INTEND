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
let starts = 0;
p.on('request', (r) => {
  if (r.url().includes(':4319/command') && r.postData()?.includes('start_request')) starts++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.keyboard.press('Control+Alt+f');
if (await p.getByLabel('Search requests').evaluate((el) => el !== document.activeElement))
  throw Error('Find did not focus');
await p.getByLabel('Switch to light theme').click();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p.locator('.keyboard-settings summary').click();
await p.getByLabel('Shortcut newRequest').fill('mod+alt+r');
await p.getByLabel('Shortcut save').click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Keyboard shortcut saved'),
);
await p.getByLabel('Shortcut findRequest').fill('mod+alt+r');
await p.getByLabel('Shortcut save').click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('another action'),
);
if ((await p.getByLabel('Shortcut findRequest').inputValue()) !== 'mod+alt+f')
  throw Error('Conflict not reverted');
await p.locator('.keyboard-settings [role=status]').filter({ hasText: 'another action' }).waitFor();
await p.screenshot({ path: join(output, 'hotkeys-settings-light.png'), fullPage: true });
await p.keyboard.press('Control+Alt+r');
if ((await p.locator('.tree-request').count()) !== 5)
  throw Error('Review dialog allowed shortcut mutation');
await p.getByTitle('Close dialog', { exact: true }).click();
await p.keyboard.press('Control+Alt+r');
await p.waitForFunction(() => document.querySelectorAll('.tree-request').length === 6);
await p.keyboard.press('Control+s');
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Workspace saved locally'),
);
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p
  .getByRole('status')
  .filter({ hasText: 'Opening local workspace' })
  .waitFor({ state: 'hidden' });
await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
await p.keyboard.press('Control+Alt+r');
await p.waitForFunction(() => document.querySelectorAll('.tree-request').length === 7);
if (starts) throw Error('Hotkey sent a request');
fs.writeFileSync(
  join(output, 'hotkeys-results.json'),
  JSON.stringify({
    findFocus: true,
    customNew: true,
    conflictReject: true,
    modalBlocks: true,
    save: true,
    persists: true,
    noSends: true,
  }),
);
await b.close();
