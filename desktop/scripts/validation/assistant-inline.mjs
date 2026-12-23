import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(650);
await p.getByRole('button', { name: 'Assistant', exact: true }).click();
if (
  !(await p.locator('.context-response-state').innerText()).includes('Current response available')
)
  throw Error('Current response context missing');
await p.getByLabel('AI model').fill('fixture-tool-model');
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('Ask assistant', { exact: true }).fill('Explain the current request');
await p.locator('.consent input').check();
await p.getByRole('button', { name: 'Create a project', exact: false }).first().click();
if (!(await p.locator('.selected-context').innerText()).includes('Create a project'))
  throw Error('Request context stale');
if (await p.locator('.consent input').isChecked()) throw Error('Consent survived request switch');
if (!(await p.locator('.context-response-state').innerText()).includes('No matching response'))
  throw Error('Stale response context leaked');
await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed');
if (!(await p.locator('.context-response-state').innerText()).includes('No matching response'))
  throw Error('Edited request kept stale response');
await p.getByLabel('Request URL').fill('{{BASE_URL}}/projects');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(600);
await p.getByRole('button', { name: 'Assistant', exact: true }).click();
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'assistant-inline.png'),
  fullPage: true,
});
await p.setViewportSize({ width: 1100, height: 800 });
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'assistant-inline-1100.png'),
  fullPage: true,
});
fs.writeFileSync(
  join(process.env.INTEND_TEST_OUTPUT, 'assistant-context-checks.json'),
  JSON.stringify(
    {
      currentResponse: true,
      requestSwitch: true,
      consentReset: true,
      editedRequestExcludesStaleResponse: true,
    },
    null,
    2,
  ),
);
await b.close();
