import { chromium } from 'playwright-core';
import { join } from 'node:path';
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(700);
const protocol = p.getByLabel('Protocol', { exact: true });
await protocol.click();
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'intend-dropdown.png'),
  fullPage: true,
});
await protocol.press('ArrowDown');
await protocol.press('Enter');
if (!(await protocol.innerText()).includes('GraphQL')) throw Error('Keyboard selection failed');
await protocol.click();
await protocol.press('Escape');
if (await p.getByRole('listbox').count()) throw Error('Escape failed');
await protocol.click();
await p.getByRole('option', { name: 'HTTP', exact: true }).click();
if (!(await protocol.innerText()).includes('HTTP')) throw Error('Pointer selection failed');
await protocol.click();
await p.locator('.request-hero h1').click();
if (await p.getByRole('listbox').count()) throw Error('Outside close failed');
await protocol.click();
await protocol.press('Tab');
if (await p.getByRole('listbox').count()) throw Error('Tab close failed');
await b.close();
