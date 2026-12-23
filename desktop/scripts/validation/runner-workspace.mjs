import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
let accept = false,
  dialogs = [];
p.on('dialog', async (d) => {
  dialogs.push(d.message());
  await (accept ? d.accept() : d.dismiss());
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByRole('heading', { name: 'Collection runner', exact: true }).waitFor();
if (await p.locator('.section-explorer input').count())
  throw Error('Run settings remain in explorer');
if (
  (await p
    .locator('.runner-workspace')
    .getByRole('button', { name: 'Run collection', exact: true })
    .count()) !== 1
)
  throw Error('Run action missing');
await p.screenshot({ path: join(out, 'runner-workspace.png') });
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p
  .getByRole('dialog', { name: 'Review collection run' })
  .getByRole('button', { name: 'Cancel', exact: true })
  .click();
if (!(await p.locator('.runner-log').innerText()).includes('No collection run yet'))
  throw Error('Cancel run sent requests');
accept = true;
await p.getByRole('button', { name: 'Run collection', exact: true }).click();
await p.getByRole('button', { name: 'Start collection run', exact: true }).click();
await p.waitForTimeout(1500);
await p.getByRole('button', { name: 'Review run report', exact: true }).waitFor();
await p.screenshot({ path: join(out, 'runner-results.png') });
await p.getByText('Repeat and pacing', { exact: true }).click();
await p.getByLabel('Runner repeat count', { exact: true }).fill('2');
await p.getByText('Data-driven run', { exact: true }).click();
await p.getByLabel('Runner data file', { exact: true }).waitFor();
await p.getByText('Saved contracts', { exact: true }).click();
await p.getByLabel('Require reviewed saved contracts', { exact: true }).waitFor();
await p.getByText('Plans and conditions', { exact: true }).click();
await p.getByText('Saved conditional plan', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Visual workflows', exact: true }).click();
await p.getByRole('button', { name: 'Add visual node', exact: true }).waitFor();
await p.setViewportSize({ width: 1100, height: 820 });
await p.screenshot({ path: join(out, 'runner-narrow.png') });
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.screenshot({ path: join(out, 'runner-narrow-light.png') });
if (errors.length) throw Error(errors.join(';'));
fs.writeFileSync(
  join(out, 'runner-workspace.json'),
  JSON.stringify(
    {
      passed: [
        'settings moved from navigation',
        'run review cancel',
        'confirmed execution and results',
        'advanced controls retained',
        'workflow editor retained',
        '1100px layout',
      ],
      errors,
    },
    null,
    2,
  ),
);
console.log('PASS runner workspace', out);
await b.close();
