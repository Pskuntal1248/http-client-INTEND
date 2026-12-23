import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1400 } });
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
const spec = {
  openapi: '3.1.0',
  security: [{ bearer: [] }, { oauth: ['private-scope'] }, {}],
  components: {
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer' }, oauth: { type: 'oauth2' } },
  },
  paths: { '/projects': { get: {} } },
};
await p.getByLabel('OpenAPI spec file').setInputFiles({
  name: 'security.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(spec)),
});
await p
  .getByRole('button', { name: 'Inspect declared security configuration', exact: true })
  .click();
await p.getByLabel('Contract report').waitFor();
let r = JSON.parse(await p.getByLabel('Contract report').inputValue());
if (
  r.state !== 'incomplete' ||
  r.alternatives.length !== 3 ||
  r.alternatives[0].schemes[0].state !== 'not-detected' ||
  !r.alternatives[2].anonymousAllowedBySpec ||
  JSON.stringify(r).includes('private-scope') ||
  sends
)
  throw Error('Securityhintsbad');
await p.getByLabel('Contract report').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'openapi-security-hints.png') });
await b.close();
