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
await p.getByRole('button', { name: 'Create a project', exact: false }).first().click();
await p.locator('.request-options').getByRole('button', { name: 'Body', exact: true }).click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(700);
await p.locator('.response-options').getByRole('button', { name: 'Body', exact: true }).click();
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'intend-body-photo.png'),
  fullPage: true,
});
await b.close();
