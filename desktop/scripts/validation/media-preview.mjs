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
let unexpected = 0;
p.on('request', (r) => {
  if (
    !new URL(r.url()).hostname.match(/^(127\.0\.0\.1|localhost)$/) &&
    !r.url().startsWith('blob:')
  )
    unexpected++;
});
await p.goto('http://127.0.0.1:1420');
await p.evaluate(() => {
  const m = document.createElement('meta');
  m.httpEquiv = 'Content-Security-Policy';
  m.content = "img-src 'self' data: blob:; object-src 'none'";
  document.head.append(m);
});
await p.getByLabel('Request URL').fill('{{BASE_URL}}/image-base64');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!(await p.getByRole('button', { name: 'Preview image', exact: true }).isVisible()))
  await p.locator('.response-view-menu summary').click();
await p.getByRole('button', { name: 'Preview image', exact: true }).click();
await p.getByAltText('Decoded response image').waitFor();
await p.waitForFunction(() => {
  const i = document.querySelector('.media-preview img');
  return i?.complete && i.naturalWidth === 320;
});
await p.screenshot({ path: join(output, 'image-preview-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(500);
await p.screenshot({ path: join(output, 'image-preview-light.png'), fullPage: true });
await p.locator('.response-view-menu summary').click();
await p.getByRole('button', { name: 'Show text', exact: true }).click();
await p.getByLabel('Request URL').fill('{{BASE_URL}}/projects');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!(await p.getByRole('button', { name: 'Preview image', exact: true }).isVisible()))
  await p.locator('.response-view-menu summary').click();
await p.getByRole('button', { name: 'Preview image', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.media-preview')?.textContent?.includes('Error:'),
);
if (await p.locator('.media-preview img').count()) throw Error('Invalid JSON rendered image');
if (unexpected) throw Error('Unexpected network');
fs.writeFileSync(
  join(output, 'media-results.json'),
  JSON.stringify({
    actualPngDecoded: true,
    noExternalRequests: true,
    invalidInputRejected: true,
    lightDark: true,
  }),
);
await b.close();
