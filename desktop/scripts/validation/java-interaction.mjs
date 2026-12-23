import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT;
if (!output) throw Error('Use the validation runner');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const token = process.env.INTEND_DEV_TOKEN;
await page.addInitScript((token) => sessionStorage.setItem('intend-dev-token', token), token);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('dialog', (dialog) => dialog.accept());
page.on('request', (r) => {
  if (r.url().includes('/command')) console.log('REQ', r.postData()?.slice(0, 1500));
});
page.on('response', async (r) => {
  if (r.url().includes('/command') && r.request().method() === 'POST')
    console.log('RES', r.status(), (await r.text()).slice(0, 1000));
});
await page.goto('http://127.0.0.1:1420');
await page.waitForTimeout(800);
const check = (condition, message) => {
  if (!condition) throw Error(message);
};
await page.getByRole('button', { name: 'List projects', exact: false }).first().click();
await page.getByRole('button', { name: 'Send', exact: true }).click();
await page.waitForTimeout(800);
await page.screenshot({ path: join(output, 'http-debug.png'), fullPage: true });
console.log(await page.locator('.response-view').innerText());
check(
  (await page.locator('.response-view').innerText()).includes('INTEND Workspace'),
  'HTTP response missing',
);
console.log('RESPONSE HTML', await page.locator('.response-options').innerHTML());
await browser.close();
