import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 940 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const errors = [],
  effects = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('request', (r) => {
  if (r.url().endsWith('/command')) {
    const c = r.postDataJSON().command;
    if (c.startsWith('account_') && c !== 'account_configuration' && c !== 'account_status')
      effects.push(c);
  }
});
await p.goto('http://127.0.0.1:1420');
const original = await p.getByLabel('Request URL').inputValue();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Account', exact: true })
  .click();
await p.getByText('Not configured. Local work stays available.', { exact: false }).waitFor();
const tabs = p.getByRole('navigation', { name: 'Account views' });
await p.screenshot({ path: join(out, 'account-workspace-disconnected-dark.png') });
await tabs.getByRole('button', { name: 'Repositories', exact: true }).click();
await p.getByRole('heading', { name: 'Sign in to review source access', exact: true }).waitFor();
await tabs.getByRole('button', { name: 'Teams', exact: true }).focus();
await p.keyboard.press('Enter');
await p.getByRole('heading', { name: 'Sign in to open private teams', exact: true }).waitFor();
if (
  (await tabs.getByRole('button', { name: 'Teams', exact: true }).getAttribute('aria-pressed')) !==
  'true'
)
  throw Error('Selection not exposed');
await p.setViewportSize({ width: 1100, height: 820 });
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.waitForTimeout(400);
await p.screenshot({ path: join(out, 'account-workspace-empty-teams-narrow-light.png') });
await p.getByRole('button', { name: 'Open identity', exact: true }).last().click();
await p.getByText('Not configured. Local work stays available.', { exact: false }).waitFor();
await p.keyboard.press('Escape');
if (
  (await p.getByLabel('Request URL').inputValue()) !== original ||
  effects.length ||
  errors.length
)
  throw Error(JSON.stringify({ effects, errors }));
fs.writeFileSync(
  join(out, 'account-workspace-proof.json'),
  JSON.stringify(
    {
      disconnectedTasks: true,
      keyboardViewSwitch: true,
      pressedState: true,
      noAccountEffectsOnViewSwitch: true,
      localEditorPreserved: true,
      noPageErrors: true,
    },
    null,
    2,
  ),
);
await b.close();
console.log('PASS account task views/disconnected/no effects/keyboard/1100light/local state');
