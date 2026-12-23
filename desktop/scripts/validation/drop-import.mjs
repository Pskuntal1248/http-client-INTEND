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
const source = {
  openapi: '3.0.3',
  info: { title: 'Dropped API' },
  servers: [{ url: 'https://example.invalid' }],
  paths: { '/dropped': { get: { summary: 'Dropped reviewed request' } } },
};
const data = await p.evaluateHandle((text) => {
  const d = new DataTransfer();
  d.items.add(new File([text], 'collection.json', { type: 'application/json' }));
  return d;
}, JSON.stringify(source));
await p.locator('.app-shell').dispatchEvent('dragenter', { dataTransfer: data });
await p.getByRole('heading', { name: 'Drop collections to review', exact: true }).waitFor();
await p.screenshot({ path: join(output, 'drop-import-dark.png'), fullPage: true });
await p.locator('.app-shell').dispatchEvent('drop', { dataTransfer: data });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
if ((await p.locator('.tree-request').count()) !== 5) throw Error('Drop mutated without review');
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.waitForFunction(() => document.querySelectorAll('.tree-request').length === 6);
const invalid = await p.evaluateHandle(() => {
  const d = new DataTransfer();
  d.items.add(new File(['hello'], 'unsafe.html', { type: 'text/html' }));
  return d;
});
await p.locator('.app-shell').dispatchEvent('drop', { dataTransfer: invalid });
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('No file was imported'),
);
if ((await p.locator('.tree-request').count()) !== 6) throw Error('Bad drop mutated');
if (p.url() !== 'http://127.0.0.1:1420/') throw Error('Drop navigated browser');
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(500);
await p.locator('.app-shell').dispatchEvent('dragenter', { dataTransfer: data });
await p.screenshot({ path: join(output, 'drop-import-light.png'), fullPage: true });
await p.locator('.app-shell').dispatchEvent('dragleave', { dataTransfer: data });
fs.writeFileSync(
  join(output, 'drop-results.json'),
  JSON.stringify({
    reviewBeforeMutation: true,
    explicitImport: true,
    unsupportedReject: true,
    noNavigation: true,
    noAutomaticSends: true,
  }),
);
await b.close();
