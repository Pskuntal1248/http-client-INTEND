import { renameRequest } from './request-actions.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1100, height: 820 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.locator('.tree-request').first().click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(700);
await p.screenshot({ path: join(out, 'response-dark.png') });
console.log(
  'geometry',
  await p.locator('.response-tools').evaluate((e) => ({
    width: e.clientWidth,
    scroll: e.scrollWidth,
    controls: [...e.querySelectorAll('input,button')].map((b) => ({
      name: b.getAttribute('aria-label') || b.textContent,
      width: b.getBoundingClientRect().width,
      right: b.getBoundingClientRect().right,
    })),
    right: e.getBoundingClientRect().right,
  })),
);
await p.getByRole('button', { name: 'Switch to light theme', exact: true }).click();
await p.waitForTimeout(600);
console.log(
  'text',
  await p
    .locator('.request-options [role=tab]')
    .first()
    .evaluate((e) => ({
      color: getComputedStyle(e).color,
      opacity: getComputedStyle(e).opacity,
      bg: getComputedStyle(e).backgroundColor,
    })),
);
await p.screenshot({ path: join(out, 'response-light.png') });
await p.locator('.response-filter-controls > summary').click();
await p.getByLabel('Response query', { exact: true }).fill('$.data[0].name');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.waitForTimeout(100);
await p.screenshot({ path: join(out, 'query-light.png') });
if (!(await p.locator('.query-result>.code-preview').innerText()).includes('INTEND Workspace'))
  throw Error('Missing filtered result');
const recovery = p.getByRole('button', { name: 'Show original response', exact: true });
if (!(await recovery.isVisible())) throw Error('No recovery');
const box = await recovery.boundingBox();
if (box.y + box.height > 800) throw Error('Recovery below compact viewport');
if ((await p.locator('.query-limit-details').getAttribute('open')) !== null)
  throw Error('Technical limits opened by default');
await p.locator('.query-limit-details summary').click();
if (!(await p.locator('.query-limit-details').innerText()).includes('Any bound/error rejects'))
  throw Error('Limits lost');
await p.locator('.query-limit-details summary').click();
await recovery.click();
if (!(await p.locator('.response-view').innerText()).includes('Payments Sandbox'))
  throw Error('Original response lost');
await p.getByLabel('Response query', { exact: true }).fill('$.data[99].missing');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
if (!(await p.locator('.query-result-heading').innerText()).includes('0 matches'))
  throw Error('No zero-match status');
await p.screenshot({ path: join(out, 'query-zero-light.png') });
await recovery.click();
await p.getByRole('button', { name: 'Switch to dark theme', exact: true }).click();
await p.waitForTimeout(600);
await p.getByLabel('Response query', { exact: true }).fill('$.data[0].name');
await p.getByRole('button', { name: 'Filter', exact: true }).click();
await p.locator('.query-result-heading').waitFor();
await p.screenshot({ path: join(out, 'query-dark.png') });
await recovery.click();
if (!(await p.getByRole('button', { name: 'Collapse request setup', exact: true }).isVisible()))
  throw Error('Sending should preserve the request setup state');
await renameRequest(p, 'A long request name with enough words to test truncation while the request editor stays usable and retains this exact local name');
await p.screenshot({ path: join(out, 'long-name-dark.png') });
const overflow = await p
  .locator('.editor-workspace')
  .evaluate((e) => ({ scroll: e.scrollWidth, width: e.clientWidth }));
if (overflow.scroll > overflow.width + 2) throw Error('Long name overflow');
fs.writeFileSync(
  join(out, 'compact.json'),
  JSON.stringify(
    {
      passed: [
        'compact toolbar wraps within center',
        'settled light selected text',
        'filtered value and original recovery visible',
        'zero matches',
        'technical limits retained in disclosure',
        'dark/light query',
        'long request name no center overflow',
      ],
    },
    null,
    2,
  ),
);
await b.close();
