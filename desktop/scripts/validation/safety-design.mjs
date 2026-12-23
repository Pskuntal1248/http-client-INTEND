import { chromium } from 'playwright-core';
import { join } from 'node:path';
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 1050 } });
let asks = 0,
  downloads = 0;
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('download', () => downloads++);
await p.route('http://127.0.0.1:4319/command', async (r) => {
  if (r.request().postDataJSON().command === 'ask_agent') asks++;
  return r.continue();
});
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
await p.getByRole('button', { name: 'Assistant', exact: true }).click();
await p.getByRole('button', { name: 'Preview exact-context review design' }).click();
const d = p.getByRole('dialog');
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'context-review-design.png'),
  fullPage: true,
});
await d.getByRole('button', { name: 'Redact account field' }).click();
if (!(await d.locator('.diff-new').innerText()).includes('[redacted]'))
  throw Error('Context diff missing');
await d.getByRole('checkbox').check();
await d.getByRole('button', { name: 'Preview approval state' }).click();
if (!(await d.locator('footer').innerText()).includes('Nothing was sent'))
  throw Error('Approval preview unclear');
await p.getByTitle('Close safety preview').click();
await p.getByRole('button', { name: 'Export', exact: true }).click();
await p.getByRole('button', { name: 'Preview credential-check design' }).click();
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'export-check-design.png'),
  fullPage: true,
});
await d.getByRole('button', { name: 'Replace candidates with variables' }).click();
if (!(await d.locator('.diff-new').innerText()).includes('{{DEMO_CREDENTIAL}}'))
  throw Error('Export replacement missing');
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'export-diff-design.png'),
  fullPage: true,
});
await d.getByRole('checkbox').check();
await d.getByRole('button', { name: 'Preview ready-to-download state' }).click();
if (asks || downloads) throw Error('Design caused side effect');
await b.close();
