import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const tabs = p.getByRole('tablist', { name: 'Request editor', exact: true });
await tabs.getByRole('tab', { name: 'Params', exact: true }).focus();
await p.keyboard.press('ArrowRight');
await tabs.getByRole('tab', { name: 'Headers', exact: true, selected: true }).waitFor();
await p.keyboard.press('End');
await tabs.getByRole('tab', { name: 'Docs', exact: true, selected: true }).waitFor();
await p.keyboard.press('Home');
await tabs.getByRole('tab', { name: 'Params', exact: true, selected: true }).waitFor();
for (const theme of ['dark', 'light']) {
  if (theme === 'light') await p.getByLabel('Switch to light theme').click();
  await p.getByRole('button', { name: 'Send', exact: true }).click();
  await p.locator('.code-preview').waitFor();
  await p.waitForFunction(() =>
    document.querySelector('.statusbar')?.textContent?.includes('0 active'),
  );
  await p.locator('.response-heading').getByText('complete', { exact: true }).waitFor();
  await p.waitForFunction(() => !document.querySelector('.request-url .stop-button'));
  await p.waitForTimeout(350);
  await p.getByRole('button', { name: 'Send', exact: true }).waitFor();
  await p.screenshot({
    path: join(process.env.INTEND_TEST_OUTPUT, `reference-${theme}.png`),
    fullPage: true,
  });
  await p.getByLabel('Protocol', { exact: true }).click();
  await p.screenshot({
    path: join(process.env.INTEND_TEST_OUTPUT, `reference-${theme}-menu.png`),
    fullPage: true,
  });
  await p.keyboard.press('Escape');
  await p.getByTitle('Collapse sidebar').click();
  await p.screenshot({
    path: join(process.env.INTEND_TEST_OUTPUT, `reference-${theme}-collapsed.png`),
    fullPage: true,
  });
  await p.getByTitle('Expand sidebar').click();
}
await p.reload();
await p.getByLabel('Switch to dark theme').waitFor();
fs.writeFileSync(
  join(process.env.INTEND_TEST_OUTPUT, 'reference-results.json'),
  JSON.stringify({ lightPersisted: true, realModelCall: false }),
);
await b.close();
