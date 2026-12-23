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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Switch to light theme').click();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p.locator('.keyboard-settings summary').click();
await p.getByLabel('Shortcut findRequest').fill('mod+s');
await p.getByLabel('Shortcut save').click();
await p.locator('.keyboard-settings [role=status]').filter({ hasText: 'another action' }).waitFor();
const contrast = async () =>
  await p
    .locator('.modal p,.modal .muted,.modal label,.modal small,.modal .eyebrow')
    .evaluateAll((els) => {
      const rgb = (s) =>
        s
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number);
      const lum = (c) =>
        c
          .map((v) => v / 255)
          .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      return els
        .filter((e) => e.getBoundingClientRect().height)
        .map((e) => {
          const fg = rgb(getComputedStyle(e).color);
          return {
            text: e.textContent.slice(0, 75),
            color: fg,
            contrastOnWhite: 1.05 / (lum(fg) + 0.05),
          };
        });
    });
let checks = await contrast();
if (checks.some((x) => x.contrastOnWhite < 4.5)) throw Error(JSON.stringify(checks));
await p.screenshot({ path: join(output, 'settings-light-readable.png'), fullPage: true });
await p.getByTitle('Close dialog', { exact: true }).click();
const incoming = JSON.parse(fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'));
incoming.requests = [{ ...incoming.requests[0], url: 'https://example.invalid/updated' }];
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'reimport.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(incoming, null, 2)),
  });
await p.getByLabel('Review JSON').waitFor();
await p.getByLabel('Merge re-import by exact folder').check();
await p.getByRole('button', { name: 'Review exact merge changes' }).click();
checks.push(...(await contrast()));
if (checks.some((x) => x.contrastOnWhite < 4.5)) throw Error(JSON.stringify(checks));
await p.screenshot({ path: join(output, 'import-review-light-readable.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'modal-contrast-results.json'),
  JSON.stringify({ checks, noSend: true }, null, 2),
);
await b.close();
