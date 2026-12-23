import { chromium } from 'playwright-core';
import { join } from 'node:path';
const b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.locator('.tree-request').first().click();
const url = await p.getByLabel('Request URL').inputValue();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.screenshot({ path: join(process.env.INTEND_TEST_OUTPUT, 'navigation-expanded.png') });
for (const name of ['Collections', 'History', 'Environments', 'Runner']) {
  await p.getByRole('button', { name, exact: true }).first().click();
  await p.getByRole('button', { name: 'Collapse left sidebar', exact: true }).click();
  if (await p.locator('.section-explorer').isVisible())
    throw Error('Left pane did not collapse ' + name);
  if (!(await p.getByRole('button', { name: 'Expand left sidebar', exact: true }).isVisible()))
    throw Error('Reopen control missing ' + name);
  await p.getByRole('button', { name: 'Expand left sidebar', exact: true }).click();
  if (!(await p.locator('.section-explorer').isVisible()))
    throw Error('Left pane not restored ' + name);
}
await p.getByRole('button', { name: 'Collections', exact: true }).click();
if ((await p.getByLabel('Request URL').inputValue()) !== url)
  throw Error('Navigation lost request');
await p.setViewportSize({ width: 1100, height: 800 });
if (!(await p.locator('.agent-panel').isVisible()))
  await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
if (await p.locator('.agent-panel').isVisible()) throw Error('Assistant not collapsed');
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
if (!(await p.locator('.agent-panel').isVisible())) throw Error('Assistant not restored');
await p.screenshot({ path: join(process.env.INTEND_TEST_OUTPUT, 'navigation-1100.png') });
console.log('PASS current destination/collapse/reopen/request retention/right pane');
await b.close();
