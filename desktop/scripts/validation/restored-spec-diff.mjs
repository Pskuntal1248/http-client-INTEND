import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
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
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
await p.getByText('Compare two local OpenAPI specs', { exact: true }).click();
for (const [which, path, method] of [
  ['Before', '/old', 'get'],
  ['After', '/new', 'post'],
]) {
  await p.getByLabel(which + ' OpenAPI spec').setInputFiles({
    name: which + '.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        openapi: '3.1.0',
        paths: { [path]: { [method]: { summary: 'PRIVATE_VALUE_' + which } } },
      }),
    ),
  });
  await p
    .getByText(which.toLowerCase() + ': ' + which + '.json loaded locally', { exact: true })
    .waitFor();
}
await p.getByRole('button', { name: 'Compare specs offline', exact: true }).click();
await p.getByLabel('OpenAPI structural diff').waitFor();
const report = JSON.parse(await p.getByLabel('OpenAPI structural diff').inputValue());
if (
  report.addedOperations[0] !== 'POST /new' ||
  report.removedOperations[0] !== 'GET /old' ||
  JSON.stringify(report).includes('PRIVATE_VALUE') ||
  sends
)
  throw Error('Bad diff or traffic');
await p.getByLabel('OpenAPI structural diff').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'spec-diff.png') });
await p
  .getByLabel('OpenAPI structural diff')
  .fill(JSON.stringify({ ...report, reviewed: true }, null, 2));
const [download] = await Promise.all([
  p.waitForEvent('download'),
  p.getByRole('button', { name: 'Download reviewed spec diff', exact: true }).click(),
]);
await download.saveAs(join(out, 'spec-diff.json'));
await b.close();
