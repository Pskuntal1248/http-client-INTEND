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
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/projects');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-metrics')?.textContent.includes('complete'),
);
await p.locator('.request-options').getByRole('tab', { name: 'Docs', exact: true }).click();
const spec = {
  openapi: '3.1.2',
  components: {
    responses: {
      'space %20 é': {
        content: { 'application/json': { schema: { type: 'object', required: ['MISSING_ID'] } } },
      },
    },
  },
  paths: {
    '/projects': {
      get: { responses: { 200: { $ref: '#%2Fcomponents%2Fresponses%2Fspace%20%2520%20é' } } },
    },
  },
};
await p.getByLabel('OpenAPI spec file').setInputFiles({
  name: 'direction.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(spec)),
});
await p.getByRole('button', { name: 'Check completed response', exact: true }).click();
await p.getByLabel('Contract report').waitFor();
const report = JSON.parse(await p.getByLabel('Contract report').inputValue()),
  draft = JSON.parse(await p.getByLabel('Contract assertion draft').inputValue()),
  expected = JSON.parse(draft.expected);
if (report.state !== 'violated' || expected.allOf[0].required?.[0] !== 'MISSING_ID' || sends !== 1)
  throw Error('Response directional required/draft wrong');
await p.getByLabel('Contract report').evaluate((e) => {
  e.style.height = '300px';
  e.scrollTop = e.scrollHeight;
});
await p.getByLabel('Contract report').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'contract-reference-fragment-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1000);
await p.screenshot({ path: join(out, 'contract-reference-fragment-light.png') });
await p.getByRole('button', { name: 'Apply reviewed schema test to editor', exact: true }).click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-metrics')?.textContent.includes('complete'),
);
await p.locator('.response-options').getByRole('tab', { name: /Tests/ }).click();
await p.waitForFunction(() =>
  document.querySelector('.test-results')?.textContent.includes('schema violated'),
);
if (!(await p.locator('.test-results .bad').count())) throw Error('Nullable enum false pass');
if (sends !== 2) throw Error('Unapproved traffic');
await b.close();
