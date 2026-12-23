import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 940 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
const url = await p.getByLabel('Request URL').inputValue();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
const dialog = await p.getByRole('dialog').boundingBox();
if (dialog.width < 1400 || dialog.height < 900) throw Error('Settings not full screen');
await p.screenshot({ path: join(out, 'settings-general.png') });
for (const name of [
  'Account',
  'Extensions',
  'Appearance',
  'Privacy and storage',
  'Keyboard shortcuts',
  'Updates',
  'Data and snapshots',
]) {
  await p
    .getByRole('navigation', { name: 'Settings categories' })
    .getByRole('button', { name, exact: true })
    .click();
  await p
    .getByRole('heading', { name: name === 'Account' ? 'Your account' : name, exact: true })
    .waitFor();
  await p.waitForTimeout(500);
  await p.screenshot({
    path: join(out, 'settings-' + name.toLowerCase().replaceAll(' ', '-') + '.png'),
  });
}
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Keyboard shortcuts', exact: true })
  .click();
await p.locator('.keyboard-settings summary').click();
await p.getByLabel('Shortcut save', { exact: true }).fill('mod+alt+9');
await p.getByLabel('Shortcut newRequest', { exact: true }).focus();
await p.getByText('Saved on this device.', { exact: true }).waitFor();
if (
  JSON.parse(await p.evaluate(() => localStorage.getItem('intend-keyboard-shortcuts'))).save !==
  'mod+alt+9'
)
  throw Error('Shortcut not persisted');
await p.getByRole('button', { name: 'Reset shortcuts', exact: true }).click();
await p.getByRole('button', { name: 'Close dialog', exact: true }).click();
if ((await p.getByLabel('Request URL').inputValue()) !== url)
  throw Error('Settings lost open request');
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'General', exact: true })
  .click();
await p.setViewportSize({ width: 1100, height: 820 });
await p.screenshot({ path: join(out, 'settings-narrow.png') });
if (errors.length) throw Error(errors.join(';'));
console.log('PASS dedicated settings screen', out);
await b.close();
