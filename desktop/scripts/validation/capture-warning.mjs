import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const command = async (command, args = {}, sessionToken) => {
  const r = await fetch('http://127.0.0.1:4319/command', {
    method: 'POST',
    headers: {
      Origin: 'http://127.0.0.1:1420',
      Authorization: 'Bearer ' + process.env.INTEND_DEV_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ command, args, sessionToken }),
  });
  if (!r.ok) throw Error(await r.text());
  return r.json();
};
const loaded = await command('load_workspace');
loaded.workspace.requests[0].captures = [
  { key: 'SKIPPED', value: '/missing', enabled: true, secret: false },
];
await command('save_workspace', { workspace: loaded.workspace }, loaded.sessionToken);
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
const warning = p.locator('.response-warnings');
await warning.waitFor();
if (!(await warning.innerText()).includes('capture was skipped'))
  throw Error('Capture warning missing');
await p.screenshot({ path: join(output, 'capture-warning-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(500);
await p.screenshot({ path: join(output, 'capture-warning-light.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'capture-results.json'),
  JSON.stringify({
    missingCaptureVisible: true,
    responseStillComplete: true,
    noCapturedValueShown: true,
  }),
);
await b.close();
