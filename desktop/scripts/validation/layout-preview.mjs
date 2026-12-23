import { chromium } from 'playwright-core';
import { join } from 'node:path';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.addInitScript(
  (token) => sessionStorage.setItem('intend-dev-token', token),
  process.env.INTEND_DEV_TOKEN,
);
await page.goto('http://127.0.0.1:1420');
await page.waitForTimeout(800);
await page.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'layout-workspace.png'),
  fullPage: true,
});
await page.getByTitle('Collapse sidebar').click();
if (await page.locator('.sidebar').isVisible()) throw Error('Sidebar did not collapse');
await page.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'layout-collapsed.png'),
  fullPage: true,
});
await page.getByTitle('Expand sidebar').click();
await page.getByRole('button', { name: 'New request', exact: true }).click();
if ((await page.locator('.request-heading .request-title').innerText()) !== 'Untitled request')
  throw Error('Single creation failed');
await page.getByTitle('Settings', { exact: true }).click();
await page
  .getByRole('button', { name: 'Close dialog', exact: true })
  .click()
  .catch(() => {});
await page.setViewportSize({ width: 1100, height: 800 });
await page.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'layout-1100.png'),
  fullPage: true,
});
await browser.close();
