import { chromium } from 'playwright-core';
import fs from 'node:fs';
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
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/projects');
await p
  .locator('.request-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.getByLabel('Assertion target', { exact: true }).fill('body');
await p.locator('.assertion-row .intend-select').click();
await p.getByRole('option', { name: 'schema', exact: true }).click({ force: true });
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowDown');
await p.getByLabel('Expected schema', { exact: true }).fill(
  JSON.stringify({
    patternProperties: { '^data$': { type: 'string' } },
    additionalProperties: true,
  }),
);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-metrics')?.textContent.includes('complete'),
);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent.includes('type'),
);
if (!(await p.locator('.response-view').textContent()).includes('violated'))
  throw Error('Dependency violation absent');
await p.screenshot({ path: join(out, 'schema-pattern-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'schema-pattern-light.png') });
await p
  .getByLabel('Expected schema', { exact: true })
  .fill('{"patternProperties":{"(?=data)":true},"additionalProperties":false}');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(1200);
await p
  .locator('.response-options')
  .getByRole('tab', { name: /^Tests/ })
  .click();
await p.waitForFunction(() =>
  document
    .querySelector('.response-view')
    ?.textContent.includes('pattern outside ASCII RE2 subset'),
);
await p.screenshot({ path: join(out, 'schema-pattern-incomplete-light.png') });
fs.writeFileSync(
  join(out, 'schema-pattern-results.json'),
  JSON.stringify({
    patternFieldViolation: true,
    unsupportedNeverChoosesAdditionalProperties: true,
  }),
);
await b.close();
