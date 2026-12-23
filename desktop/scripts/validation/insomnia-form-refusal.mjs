import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1100 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let starts = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'start_request') starts++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const before = await p.locator('.tree-request').count(),
  url = await p.getByLabel('Request URL').inputValue();
const doc = {
  type: 'collection.insomnia.rest/5.0',
  name: 'Unsafe form fixture',
  collection: [
    {
      name: 'Must not import',
      method: 'POST',
      url: 'http://127.0.0.1:4320/imported-form',
      body: {
        mimeType: 'multipart/form-data',
        params: [
          { name: 'tag', value: 'one' },
          { name: 'ignored-option', value: 'two', disabled: true, contentType: 'image/png' },
        ],
      },
    },
  ],
};
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'unsupported-form.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p
  .getByText('Insomnia form supports bounded literal text parts only', { exact: false })
  .waitFor();
if (
  (await p.locator('.tree-request').count()) !== before ||
  (await p.getByLabel('Request URL').inputValue()) !== url ||
  (await p.getByRole('heading', { name: 'Review import', exact: true }).count()) ||
  starts
)
  throw Error('Partial import/traffic');
await p.screenshot({ path: join(out, 'insomnia-form-refusal-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'insomnia-form-refusal-light.png') });
await b.close();
