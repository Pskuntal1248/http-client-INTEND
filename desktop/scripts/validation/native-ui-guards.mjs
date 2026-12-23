import { renameRequest } from './request-actions.mjs';
// Stubbed native IPC validates frontend state only. It does not prove native updater behavior.
import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
let installs = 0,
  saves = 0;
let saveWaiting = false;
const request = {
  id: 'one',
  name: 'Guard request',
  collection: 'Guards',
  protocol: 'http',
  method: 'GET',
  url: 'http://localhost',
  headers: [],
  params: [],
  body: '',
  variables: '{}',
  auth: { kind: 'none', username: '', secret: '' },
  assertions: [],
  captures: [],
  notes: '',
};
const workspace = {
  version: 1,
  name: 'Guards',
  requests: [request],
  environments: [{ id: 'local', name: 'Local', values: [] }],
  selectedEnvironment: 'local',
};
await page.exposeFunction('nativeFixture', async (name, args) => {
  if (name === 'load_workspace') return { sessionToken: 'A', workspace };
  if (name === 'list_projects') return [{ id: 'default', name: 'Guards', description: '' }];
  if (name === 'check_update')
    return { configured: true, available: true, version: '3.0.1', message: 'Fixture update only' };
  if (name === 'save_workspace') {
    saves++;
    saveWaiting = true;
    await new Promise((r) => setTimeout(r, 900));
    saveWaiting = false;
    return null;
  }
  if (name === 'install_update') {
    installs++;
    await new Promise((r) => setTimeout(r, 700));
    return { message: 'Fixture installed, no real installer executed' };
  }
  return null;
});
await page.addInitScript(() => {
  window.__TAURI_INTERNALS__ = { invoke: (_, { name, args }) => window.nativeFixture(name, args) };
});
page.on('dialog', (d) => d.accept());
await page.goto('http://127.0.0.1:1420');
await page.waitForTimeout(400);
await renameRequest(page, 'Unsaved');
await page.getByTitle('Settings', { exact: true }).first().click();
await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
await page.getByRole('button', { name: 'Install 3.0.1', exact: true }).click();
if (installs) throw Error('Dirty workspace allowed update');
await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
await page.getByRole('button', { name: 'Save changes', exact: true }).click();
await page.getByTitle('Settings', { exact: true }).first().click();
await page.getByRole('button', { name: 'Install 3.0.1', exact: true }).click();
if (installs || !saveWaiting) throw Error('Pending save allowed update');
await page.waitForTimeout(1000);
await page.getByRole('button', { name: 'Install 3.0.1', exact: true }).click();
await page.waitForTimeout(100);
if (
  installs !== 1 ||
  !(await page.getByRole('alert').innerText()).includes('Installing verified update')
)
  throw Error('Install overlay missing');
await page.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'install-ui-fixture.png'),
  fullPage: true,
});
await page.waitForTimeout(800);
fs.writeFileSync(
  join(process.env.INTEND_TEST_OUTPUT, 'native-ui-guard-results.json'),
  JSON.stringify({
    dirtyBlocked: true,
    pendingSaveBlocked: true,
    installOverlay: true,
    installs,
    saves,
    nativeRuntimeProof: false,
  }),
);
await browser.close();
