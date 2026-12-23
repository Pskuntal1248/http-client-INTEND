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
await p.waitForTimeout(300);
const check = await tabs.evaluate((el) => {
  const t = el.querySelector('[aria-selected=true]').getBoundingClientRect(),
    i = el.querySelector('.resource-tab-indicator').getBoundingClientRect();
  return {
    tab: { x: t.x, width: t.width },
    indicator: { x: i.x, width: i.width },
    border: getComputedStyle(el.querySelector('[aria-selected=true]')).borderBottomColor,
    after: getComputedStyle(el.querySelector('[aria-selected=true]'), '::after').display,
  };
});
if (
  Math.abs(check.tab.x - check.indicator.x) > 1 ||
  check.tab.width !== check.indicator.width ||
  check.after !== 'none'
)
  throw Error(JSON.stringify(check));
await p.getByLabel('Protocol', { exact: true }).click();
await p.keyboard.press('ArrowDown');
await p.keyboard.press('Escape');
if (await p.getByRole('listbox').count()) throw Error('Escape failed');
await p.getByLabel('Protocol', { exact: true }).click();
await p.keyboard.press('Tab');
if (await p.getByRole('listbox').count()) throw Error('Tab failed');
await p.getByLabel('Protocol', { exact: true }).click();
await p.locator('.request-heading').click();
if (await p.getByRole('listbox').count()) throw Error('Outside failed');
await p.emulateMedia({ reducedMotion: 'reduce' });
await p.getByLabel('Protocol', { exact: true }).click();
if ((await p.getByRole('listbox').evaluate((el) => getComputedStyle(el).animationName)) !== 'none')
  throw Error('Reduced motion failed');
await p.keyboard.press('Escape');
await p.setViewportSize({ width: 1100, height: 800 });
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'resource-1100.png'),
  fullPage: true,
});
fs.writeFileSync(
  join(process.env.INTEND_TEST_OUTPUT, 'resource-results.json'),
  JSON.stringify({ singleIndicator: check, keyboardMenu: true, reducedMotion: true }),
);
await b.close();
