import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1400 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'mcp_send') sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'MCP', exact: true }).click();
await p.getByLabel('MCP endpoint').fill('http://127.0.0.1:4320/mcp-slow');
await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
await p.getByLabel('Exact MCP payload').waitFor();
await p.getByLabel('Approve exact MCP call').check();
await p.getByRole('button', { name: 'Send this MCP call', exact: true }).click();
for (let i = 0; i < 100 && !fs.existsSync(join(out, 'mcp-slow-wire.txt')); i++)
  await p.waitForTimeout(20);
if (!fs.existsSync(join(out, 'mcp-slow-wire.txt'))) throw Error('fixturemissed');
await p.getByRole('button', { name: 'Stop MCP call', exact: true }).click();
await p
  .getByRole('button', { name: 'Prepare exact MCP review', exact: true })
  .waitFor({ state: 'visible' });
await p.waitForFunction(() =>
  [...document.querySelectorAll('.mcp-inspector button')].some(
    (b) => b.textContent === 'Prepare exact MCP review' && !b.disabled,
  ),
);
if ((await p.getByLabel('MCP result').count()) || sends !== 1)
  throw Error('cancelcompleted/retried');
await p
  .getByRole('button', { name: 'Prepare exact MCP review', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mcp-cancelled.png') });
await p.getByLabel('MCP endpoint').fill('http://127.0.0.1:4320/mcp');
await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
await p.getByLabel('Exact MCP payload').waitFor();
await p.getByRole('button', { name: 'Decline MCP call', exact: true }).click();
if (sends !== 1) throw Error('automaticretry');
await b.close();
