import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 940 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'start_request') sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.locator('.history-item').click();
await p.getByRole('heading', { name: 'Retained response', exact: true }).waitFor();
const original = await p.locator('.history-response-body').innerText();
await p.route('http://127.0.0.1:4319/command', async (route) => {
  const body = route.request().postDataJSON();
  if (body.command === 'poll_run')
    await route.fulfill({ status: 410, contentType: 'text/plain', body: 'Retained run expired' });
  else await route.continue();
});
await p.locator('.history-item').click();
await p.waitForFunction(() =>
  document
    .querySelector('.statusbar')
    ?.textContent.includes('Historical response is no longer available'),
);
if ((await p.locator('.history-response-body').innerText()) !== original || sends !== 1)
  throw Error('Unavailable retrieval overwrote detail or resent');
await p.screenshot({ path: join(out, 'history-unavailable.png') });
await p.unroute('http://127.0.0.1:4319/command');
let release,
  waiting = false;
const gate = new Promise((r) => (release = r));
await p.route('http://127.0.0.1:4319/command', async (route) => {
  if (route.request().postDataJSON().command === 'poll_run' && !waiting) {
    waiting = true;
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  } else await route.continue();
});
await p.locator('.history-item').click();
while (!waiting) await p.waitForTimeout(10);
await p.locator('.project-switcher').click();
await p.getByRole('button', { name: 'Manage projects', exact: true }).click();
await p.getByLabel('New project name').fill('History isolation');
await p.getByRole('button', { name: 'Create local project', exact: true }).click();
await p.waitForTimeout(400);
release();
await p.waitForTimeout(400);
await p.getByRole('button', { name: 'History', exact: true }).click();
await p.getByRole('heading', { name: 'No executions yet', exact: true }).waitFor();
if (
  (await p.locator('.history-response-body').count()) ||
  (await p.locator('.history-item').count()) ||
  sends !== 1
)
  throw Error('Project retained prior execution');
await p.screenshot({ path: join(out, 'history-project-isolation.png') });
fs.writeFileSync(
  join(out, 'history-unavailable-proof.json'),
  JSON.stringify(
    {
      controlledExpiryFailure: true,
      priorDetailPreserved: true,
      noExtraSends: true,
      delayedProjectResponseIgnored: true,
      projectHistoryEmpty: true,
    },
    null,
    2,
  ),
);
await b.close();
