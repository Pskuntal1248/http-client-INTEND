import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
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
const panel = p.locator('.mcp-inspector');
const m = await panel.evaluate((e) => {
  const cs = getComputedStyle(e);
  return { scrollH: e.scrollHeight, clientH: e.clientHeight, overflowY: cs.overflowY };
});
console.log('PANEL METRICS:', JSON.stringify(m));
const bearer = p
  .locator('.mcp-inspector input[type=password],.mcp-inspector input[autocomplete=off]')
  .first();
await bearer.scrollIntoViewIfNeeded();
await p.waitForTimeout(200);
await p.screenshot({ path: join(output, 'mcp-scrolled-dark.png') });
const vis = await bearer.isVisible();
const box = await bearer.boundingBox();
const pbox = await panel.boundingBox();
console.log(
  'BEARER visible:',
  vis,
  'box y:',
  box && Math.round(box.y),
  'panel bottom:',
  pbox && Math.round(pbox.y + pbox.height),
);
await bearer.focus();
console.log('FOCUS reachable:', await bearer.evaluate((e) => document.activeElement === e));
await bearer.press('k');
console.log('TYPED into bearer ok');
await b.close();
