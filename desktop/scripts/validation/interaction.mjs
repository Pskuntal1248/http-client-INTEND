import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT;
if (!output) throw Error('Use the validation runner');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const token = process.env.INTEND_DEV_TOKEN;
await page.addInitScript((token) => sessionStorage.setItem('intend-dev-token', token), token);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('dialog', (dialog) => dialog.accept());
await page.goto('http://127.0.0.1:1420');
await page.waitForTimeout(800);
const check = (condition, message) => {
  if (!condition) throw Error(message);
};
await page.getByRole('button', { name: 'List projects', exact: false }).first().click();
await page.getByRole('button', { name: 'Send', exact: true }).click();
await page.waitForTimeout(800);
check(
  (await page.locator('.response-view').innerText()).includes('INTEND Workspace'),
  'HTTP response missing',
);
await page.locator('.response-options').getByRole('tab', { name: 'Headers', exact: true }).click();
check(
  (await page.locator('.response-view').innerText()).includes('content-type'),
  'Response headers missing',
);
await page.locator('.response-options').getByRole('tab', { name: /Tests/ }).click();
check(
  (await page.locator('.response-view').innerText()).includes('status equals 200'),
  'Assertion missing',
);
await page.getByRole('button', { name: 'Explore GraphQL', exact: false }).first().click();
await page.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await page.getByRole('button', { name: 'Send', exact: true }).click();
await page.waitForTimeout(700);
check(
  (await page.locator('.response-view').innerText()).includes('INTEND Workspace'),
  'GraphQL response missing',
);
await page.getByRole('button', { name: 'Project events', exact: false }).first().click();
await page.getByRole('button', { name: 'Connect', exact: true }).click();
await page.waitForTimeout(700);
check((await page.locator('.response-view').innerText()).includes('project'), 'SSE event missing');
await page.getByRole('button', { name: 'List projects', exact: false }).first().click();
await page.getByLabel('Request URL').fill('http://127.0.0.1:1/unreachable');
await page.getByRole('button', { name: 'Send', exact: true }).click();
await page.waitForTimeout(700);
check(
  (await page.locator('.response-view').innerText()).includes('Could not connect'),
  'Failure state missing',
);
await page.screenshot({ path: join(output, 'failure-state.png'), fullPage: true });
await page.getByLabel('Request URL').fill('{{BASE_URL}}/projects');
await page.getByRole('button', { name: 'Save changes', exact: true }).click();
await page.waitForTimeout(300);
await page.reload();
await page.waitForTimeout(600);
check(
  (await page.locator('.collection-tree').innerText()).includes('List projects'),
  'Persistence failed',
);
await page.locator('.collection-import-options>summary').click();
await page.getByRole('button', { name: 'Export', exact: true }).click();
check(
  (await page.getByLabel('Review JSON').inputValue()).includes('"version": 1'),
  'Export missing version',
);
await page.getByRole('button', { name: 'Cancel', exact: true }).click();
await page.getByRole('button', { name: 'cURL', exact: true }).click();
await page
  .getByLabel('Review JSON')
  .fill(`curl 'http://127.0.0.1:4320/projects' -H 'Accept: application/json'`);
await page.getByRole('button', { name: 'Import into editor', exact: true }).click();
await page.waitForTimeout(300);
check(
  (await page.locator('.request-heading .request-title').innerText()) === 'Imported cURL',
  'cURL import failed',
);
await page.getByTitle('Environments').click();
await page.getByRole('button', { name: 'New environment', exact: false }).click();
const environmentDialog = page.getByRole('dialog', { name: 'New environment', exact: true });
await environmentDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
await page.waitForTimeout(100);
// Cancel leaves the current environment unchanged.
await page.getByTitle('Collections', { exact: true }).click();
await page.getByRole('button', { name: 'List projects', exact: false }).first().click();
if (!(await page.locator('.docked-assistant').count()))
  await page.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
await page.locator('.assistant-context-settings>summary').click();
await page.locator('.provider-settings>summary').click();
await page.getByLabel('AI model', { exact: true }).fill('fixture-tool-model');
await page.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await page.getByLabel('Ask assistant').fill('Inspect this request and propose reviewed notes.');
await page.locator('.consent input').check();
await page.getByRole('button', { name: 'Investigate request', exact: true }).click();
for (let t = 0; t < 2; t++) {
  await page.getByLabel('Approve exact model payload', { exact: true }).check();
  await page.getByRole('button', { name: 'Send this model turn', exact: true }).click();
  await page.waitForTimeout(450);
}
await page.waitForTimeout(500);
check(
  (await page.locator('.agent-answer').innerText()).includes('Fixture-only'),
  'Agent fixture response missing',
);
await page.getByRole('button', { name: 'Review proposed patch', exact: true }).click();
check((await page.getByLabel('Review JSON').inputValue()).includes('notes'), 'Patch missing');
await page.screenshot({ path: join(output, 'agent-review.png'), fullPage: true });
await page.getByRole('button', { name: 'Apply reviewed patch to editor', exact: true }).click();
await page.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
check(
  (await page.getByLabel('Request notes').inputValue()).includes('Fixture reviewed note'),
  'Patch not applied',
);
check(errors.length === 0, `Browser errors: ${errors}`);
fs.writeFileSync(
  join(output, 'ui-interactions.json'),
  JSON.stringify(
    {
      passed: [
        'HTTP response',
        'response headers',
        'assertion display',
        'GraphQL POST',
        'SSE events',
        'network failure',
        'save/reload',
        'export preview',
        'cURL import',
        'agent tool loop fixture',
        'patch review/apply',
      ],
      browserErrors: errors,
    },
    null,
    2,
  ),
);
await browser.close();
