import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('tab', { name: 'MCP', exact: true }).click();
await p.locator('.mcp-inspector label').first().waitFor();
const display = await p
  .locator('.mcp-inspector label')
  .first()
  .evaluate((e) => getComputedStyle(e).display);
if (display !== 'flex') throw Error('MCP inspector label styling missing: ' + display);
const width = await p
  .locator('.mcp-inspector label input,.mcp-inspector label select')
  .first()
  .evaluate((e) => getComputedStyle(e).width);
const labelWidth = await p
  .locator('.mcp-inspector label')
  .first()
  .evaluate((e) => getComputedStyle(e).width);
if (width !== labelWidth) throw Error('MCP inspector input not full width');
await p.screenshot({ path: join(output, 'mcp-appearance-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(300);
await p.screenshot({ path: join(output, 'mcp-appearance-light.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'mcp-appearance-results.json'),
  JSON.stringify({ labelFlex: true, fullWidthInputs: true, restoredRule: true }),
);
await b.close();
