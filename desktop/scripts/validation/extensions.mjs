import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true, executablePath: '/usr/bin/google-chrome-stable' }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Extensions', exact: true })
  .click();
await p.getByText('Declarative extension packs', { exact: true }).click();
const packs = [
  {
    id: 'fixture',
    name: 'Fixture',
    tags: [{ name: 'digest', kind: 'sha256', input: 'abc' }],
    authHeaders: [{ name: 'X-Custom-Auth', value: 'Token {{authSecret}}' }],
  },
];
await p
  .getByLabel('Extension packs JSON')
  .fill(JSON.stringify([{ ...packs[0], script: 'never executed' }]));
await p.getByRole('button', { name: 'Apply reviewed extension packs', exact: true }).click();
await p.getByText('Invalid extension pack', { exact: false }).waitFor();
await p.getByLabel('Extension packs JSON').fill(JSON.stringify(packs, null, 2));
await p.getByRole('button', { name: 'Apply reviewed extension packs', exact: true }).click();
await p.getByText('Extension packs applied to editor.', { exact: false }).waitFor();
await p
  .getByRole('button', { name: 'Apply reviewed extension packs', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(output, 'extensions-settings.png'), fullPage: true });
await p.getByRole('button', { name: 'Close dialog', exact: true }).click();
await p.getByLabel('Request URL').fill('{{BASE_URL}}/extension-api/{{plugin.fixture.digest}}');
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type').click();
await p.getByRole('option', { name: 'Declarative auth extension', exact: true }).click();
await p.getByLabel('Authentication extension ID').fill('fixture');
await p.locator('.auth-fields input[type=password]').fill('fixture-private');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(850);
const response = await p.locator('.response-view').innerText();
if (
  !response.includes('"extensionAuthenticated": true') ||
  !response.includes('"tagExpanded": true')
)
  throw Error('Extension not on wire: ' + response);
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(400);
const saved = fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8');
if (saved.includes('fixture-private')) throw Error('Session extension secret saved');
if (!JSON.parse(saved).extensions?.length) throw Error('Pack not saved');
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(450);
await p.screenshot({ path: join(output, 'extensions-light-wire.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'extensions-results.json'),
  JSON.stringify({
    noCodeReject: true,
    reviewApply: true,
    actualAuthAndTag: true,
    sessionSecretNotSaved: true,
    packSaved: true,
  }),
);
await b.close();
