import { renameRequest } from './request-actions.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1100, height: 820 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.locator('.tree-request').first().click();
await p.getByLabel('Search requests', { exact: true }).fill('no-such-request-audit-236');
await p.screenshot({ path: join(out, 'search-empty.png') });
const empty = {
  visibleRequests: await p.locator('.tree-request').count(),
  emptyMessage: await p.locator('.collection-tree').innerText(),
};
await p.getByLabel('Search requests', { exact: true }).fill('');
const trigger = p.getByRole('button', { name: 'Toggle Project API', exact: true });
await trigger.focus();
await p.keyboard.press('Shift+F10');
const keyboardMenuCount = await p.getByRole('menu', { name: 'Collection actions' }).count();
await p.keyboard.press('Escape');
await p.locator('.collection-heading').first().click({ button: 'right' });
const focusInMenu = await p
  .getByRole('menu', { name: 'Collection actions' })
  .evaluate((e) => e.contains(document.activeElement));
await p.screenshot({ path: join(out, 'context-menu.png') });
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'Clear filters', exact: true }).count();
const tabs = {
  tablistCount: await p.locator('.request-tabs[role=tablist]').count(),
  selectedTabs: await p.locator('.request-tabs [aria-selected=true]').count(),
};
if (
  keyboardMenuCount !== 1 ||
  !focusInMenu ||
  tabs.tablistCount !== 1 ||
  tabs.selectedTabs !== 1 ||
  !empty.emptyMessage.includes('No matching requests')
)
  throw Error('Navigation gap not fixed');
await p.getByLabel('Search requests', { exact: true }).fill('no-such-request-audit-236');
await p.getByRole('button', { name: 'Clear filters', exact: true }).click();
if ((await p.locator('.tree-request').count()) !== 5) throw Error('Clear filter failed');
await p.locator('.tree-request').nth(1).click();
const tablist = p.getByRole('tablist', { name: 'Open requests and source files' });
const current = tablist.getByRole('tab', { selected: true });
await current.focus();
await p.keyboard.press('ArrowLeft');
if (!(await tablist.getByRole('tab', { selected: true }).innerText()).includes('List projects'))
  throw Error('Tab left');
await p.keyboard.press('End');
if (!(await tablist.getByRole('tab', { selected: true }).innerText()).includes('Create a project'))
  throw Error('Tab end');
await renameRequest(p, 'Retained draft');
await p.keyboard.press('Control+s');
await tablist.getByRole('tab', { selected: true }).focus();
await p.keyboard.press('Home');
await p.keyboard.press('End');
if ((await p.locator('.request-heading .request-title').innerText()) !== 'Retained draft')
  throw Error('Tab navigation lost edits');
await p.getByRole('button', { name: 'Toggle Project API', exact: true }).focus();
await p.keyboard.press('Shift+F10');
await p.getByRole('menuitem', { name: 'New request...', exact: true }).press('Escape');
if (
  !(await p
    .getByRole('button', { name: 'Toggle Project API', exact: true })
    .evaluate((e) => e === document.activeElement))
)
  throw Error('Menu Escape focus');
await p.keyboard.press('Shift+F10');
await p.getByRole('menuitem', { name: 'New request...', exact: true }).press('Enter');
await p.getByRole('dialog', { name: 'Create request' }).waitFor();
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'Switch to light theme', exact: true }).click();
await p.getByLabel('Search requests', { exact: true }).fill('missing-light');
await p.screenshot({ path: join(out, 'search-empty-light.png') });
await p.getByRole('button', { name: 'Clear filters', exact: true }).click();
await p.getByRole('button', { name: 'Toggle Project API', exact: true }).focus();
await p.keyboard.press('Shift+F10');
await p.screenshot({ path: join(out, 'context-menu-light.png') });
await p.keyboard.press('Escape');
await p.setViewportSize({ width: 1440, height: 940 });
await p.screenshot({ path: join(out, 'tabs-light.png') });
fs.writeFileSync(
  join(out, 'gap-audit.json'),
  JSON.stringify(
    {
      empty,
      keyboardMenuCount,
      focusInMenu,
      tabs,
      passed: [
        'no match explanation',
        'clear filters',
        'context menu focus and Escape restore',
        'keyboard menu activation',
        'tab arrow/Home/End',
        'retained edited request',
        '1100 dark/light and1440 light',
      ],
    },
    null,
    2,
  ),
);
console.log('PASS navigation gap checks', out);
await b.close();
