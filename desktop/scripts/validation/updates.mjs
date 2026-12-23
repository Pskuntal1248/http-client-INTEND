import { chromium } from 'playwright-core';
import { join } from 'node:path';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await page.goto('http://127.0.0.1:1420');
await page.waitForTimeout(500);
await page.getByTitle('Settings', { exact: true }).first().click();
await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
if (!(await page.locator('.settings-modal').innerText()).includes('browser preview cannot install'))
  throw Error('Browser updater gate missing');
await page.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'update-settings.png'),
  fullPage: true,
});
await browser.close();
