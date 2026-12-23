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
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Create a project', exact: false }).first().click();
const tabs = p.getByRole('tablist', { name: 'Request editor', exact: true });
await tabs.getByRole('tab', { name: 'Docs', exact: true }).click();
await p.locator('.template-help summary').click();
for (const theme of ['dark', 'light']) {
  if (theme === 'light') await p.getByLabel('Switch to light theme').click();
  await p.waitForTimeout(250);
  await p.screenshot({ path: join(output, `template-help-${theme}.png`), fullPage: true });
}
await tabs.getByRole('tab', { name: 'Body', exact: true }).click();
const body = JSON.stringify({
  a: '{{uuid}}',
  b: '{{uuid}}',
  ms: '{{timestampMs}}',
  iso: '{{isoTimestamp}}',
  random: '{{randomInt}}',
});
await p.getByLabel('Request body').fill(body);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
const result = JSON.parse(await p.locator('.code-preview pre').innerText()).received;
if (
  result.a !== result.b ||
  !result.a.match(/^[0-9a-f-]{36}$/) ||
  Number(result.ms) !== Date.parse(result.iso) ||
  Number(result.random) < 0 ||
  Number(result.random) > 999999
)
  throw Error('Dynamic values invalid');
if ((await p.getByLabel('Request body').inputValue()) !== body)
  throw Error('Templates overwritten');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Workspace saved locally'),
);
const saved = JSON.parse(
  fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'),
).requests.find((x) => x.id === 'create');
if (saved.body !== body) throw Error('Resolved template persisted instead of original');
fs.writeFileSync(
  join(output, 'template-values-results.json'),
  JSON.stringify({
    dynamicValues: true,
    repeatedStable: true,
    editorPreserved: true,
    savedTemplatePreserved: true,
  }),
);
await b.close();
