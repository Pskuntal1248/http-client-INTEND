import { renameRequest } from './request-actions.mjs';
import { chromium } from 'playwright-core';
import { join } from 'node:path';
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
const sep = p.getByRole('separator', { name: 'Resize request and response' });
await sep.focus();
await sep.press('ArrowDown');
if ((await sep.getAttribute('aria-valuenow')) !== '175') throw Error('Keyboard resize failed');
const rect = await sep.boundingBox();
await p.mouse.move(rect.x + 100, rect.y + 3);
await p.mouse.down();
await p.mouse.move(rect.x + 100, rect.y + 43);
await p.mouse.up();
if (Number(await sep.getAttribute('aria-valuenow')) < 200) throw Error('Pointer resize failed');
await sep.dblclick();
if ((await sep.getAttribute('aria-valuenow')) !== '155') throw Error('Resize reset failed');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(650);
if ((await p.locator('.line-numbers span').count()) < 2) throw Error('Line numbers missing');
await renameRequest(p, 'Updated request');
await p.keyboard.press('Control+s');
await p.waitForTimeout(350);
if (!(await p.getByRole('button', { name: 'Saved locally', exact: true }).isVisible()))
  throw Error('Save shortcut failed');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(650);
await p.getByTitle('Collapse sidebar').click();
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'ux-response.png'),
  fullPage: true,
});
await p.getByLabel('Request URL').fill('http://127.0.0.1:1/unavailable');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(700);
await p.screenshot({ path: join(process.env.INTEND_TEST_OUTPUT, 'ux-error.png'), fullPage: true });
await p.keyboard.press('Control+Alt+n');
if ((await p.locator('.request-heading .request-title').innerText()) !== 'Untitled request')
  throw Error('New shortcut failed');
await p.setViewportSize({ width: 1100, height: 800 });
await p.screenshot({ path: join(process.env.INTEND_TEST_OUTPUT, 'ux-1100.png'), fullPage: true });
await b.close();
