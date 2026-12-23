import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
p.on('dialog', (d) => d.accept());
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0;
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['start_request', 'ask_agent'].includes(r.postDataJSON().command)
  )
    sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
const captured = {
  log: {
    version: '1.2',
    entries: [
      {
        request: {
          method: 'POST',
          url: 'http://127.0.0.1:4320/echo-data?x=1&x=2',
          httpVersion: 'HTTP/1.1',
          cookies: [],
          headers: [
            { name: 'X-Duplicate', value: 'one' },
            { name: 'X-Duplicate', value: 'two' },
            { name: 'Authorization', value: 'PRIVATE_CAPTURED_AUTH' },
            { name: 'Content-Length', value: '900' },
          ],
          queryString: [
            { name: 'x', value: '1' },
            { name: 'x', value: '2' },
          ],
          postData: { mimeType: 'application/json', text: '{"fixture":"HAR_BODY"}' },
          bodySize: 22,
        },
        response: { status: 200, content: { text: 'PRIVATE_CAPTURED_RESPONSE' } },
      },
    ],
  },
};
await p
  .locator('input[type=file][multiple]')
  .last()
  .setInputFiles({
    name: 'capture.har',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(captured)),
  });
const editor = p.getByLabel('Review JSON', { exact: true });
await editor.waitFor();
const w = JSON.parse(await editor.inputValue());
if (
  w.requests.length !== 1 ||
  JSON.stringify(w).includes('PRIVATE_CAPTURED') ||
  w.requests[0].headers.find((x) => x.key === 'Content-Length') ||
  sends
)
  throw Error('Capture review privacy/framing/send');
w.requests[0].headers = w.requests[0].headers.filter((x) => x.key !== 'Authorization');
w.requests[0].assertions = [{ target: 'status', operator: 'equals', expected: '200' }];
await editor.fill(JSON.stringify(w, null, 2));
await editor.evaluate((e) => {
  e.scrollTop = 0;
  e.setSelectionRange(0, 0);
});
await p.screenshot({ path: join(out, 'har-import-review-dark.png') });
await p.getByRole('button', { name: 'Import reviewed workspace', exact: true }).click();
await p.getByRole('button', { name: 'HAR entry 1', exact: false }).first().click();
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
if (
  !(await p.getByLabel('Request notes').inputValue()).includes('not timing/dependency replay') ||
  sends
)
  throw Error('Review boundary lost');
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.getByLabel('Request notes').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'har-import-notes-light.png') });
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
await p.reload();
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.locator('.tree-request').filter({ hasText: 'HAR entry 1' }).dblclick();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="Request URL"]')?.value.includes('/echo-data'),
);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
if (sends !== 1 || !(await p.locator('.response-view').innerText()).includes('HAR_BODY'))
  throw Error('Explicit reproduction failed');
await p.locator('.request-options').getByRole('tab', { name: /Tests/ }).click();
await p.screenshot({ path: join(out, 'har-explicit-replay-light.png') });
captured.log.entries[0].request.postData.mimeType = 'application/octet-stream';
await p
  .locator('input[type=file][multiple]')
  .last()
  .setInputFiles({
    name: 'refused.har',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(captured)),
  });
await p
  .getByText('Error: HAR raw body supports declared UTF8 text/JSON/XML/GraphQL/form only', {
    exact: false,
  })
  .waitFor();
if ((await p.getByRole('heading', { name: 'Review import', exact: true }).count()) || sends !== 1)
  throw Error('Refused binary capture partially imported/sent');
await b.close();
