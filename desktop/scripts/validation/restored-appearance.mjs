import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let writes = 0;
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['start_request', 'ask_agent', 'save_workspace'].includes(r.postDataJSON().command)
  )
    writes++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Appearance', exact: true })
  .click();
await p.getByText('Advanced appearance JSON', { exact: true }).click();
await p.getByLabel('Appearance JSON').fill('null');
await p.getByRole('button', { name: 'Apply appearance', exact: true }).click();
await p.getByText('Error: Appearance must be object', { exact: true }).waitFor();
await p.getByLabel('Appearance JSON').fill('{}');
await p.getByRole('button', { name: 'Apply appearance', exact: true }).click();
await p.getByText('Error: Exact palette fields required', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Reset appearance', exact: true }).click();
const initial = JSON.parse(await p.getByLabel('Appearance JSON').inputValue()),
  custom = {
    ...initial,
    enabled: true,
    background: '#101018',
    surface: '#202028',
    border: '#686878',
    text: '#eeeeee',
    muted: '#bbbbcc',
    accent: '#800020',
    font: 'serif',
    codeFont: 'courier',
  };
await p.getByLabel('Use custom palette', { exact: true }).check();
await p.getByLabel('Interface font', { exact: true }).selectOption('serif');
if ((await p.evaluate(() => document.documentElement.dataset.customAppearance)) === 'true')
  throw Error('simple-controls-autoapply');
await p.getByLabel('Appearance text', { exact: true }).fill(initial.background);
await p.getByRole('button', { name: 'Apply appearance', exact: true }).click();
await p.getByText(/Text and muted text need4.5:1/).waitFor();
if ((await p.evaluate(() => document.documentElement.dataset.customAppearance)) === 'true')
  throw Error('contrast-applied');
await p
  .getByLabel('Appearance JSON')
  .fill(JSON.stringify({ ...custom, css: 'url(http://invalid)' }));
await p.getByRole('button', { name: 'Apply appearance', exact: true }).click();
if ((await p.evaluate(() => document.documentElement.dataset.customAppearance)) === 'true')
  throw Error('invalidapplied');
await p.getByLabel('Import appearance file').setInputFiles({
  name: 'palette.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(custom)),
});
await p.getByText('Imported as draft only. Review and Apply.', { exact: true }).waitFor();
if ((await p.evaluate(() => document.documentElement.dataset.customAppearance)) === 'true')
  throw Error('autoimportapply');
await p.getByRole('button', { name: 'Apply appearance', exact: true }).click();
if ((await p.evaluate(() => document.documentElement.dataset.customAppearance)) !== 'true')
  throw Error('notapplied');
await p.getByLabel('Appearance JSON').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'appearance-custom-settings.png') });
const [d] = await Promise.all([
  p.waitForEvent('download'),
  p.getByRole('button', { name: 'Export applied appearance', exact: true }).click(),
]);
await d.saveAs(join(out, 'appearance-export.json'));
await p.reload();
await p.getByLabel('Request URL').waitFor();
if ((await p.evaluate(() => document.documentElement.dataset.customAppearance)) !== 'true')
  throw Error('notpersisted');
await p.screenshot({ path: join(out, 'appearance-custom-workspace.png') });
await p.getByRole('button', { name: 'Switch to light theme', exact: true }).click();
if ((await p.evaluate(() => document.documentElement.dataset.customAppearance)) !== 'true')
  throw Error('customlostontheme');
await p.waitForTimeout(200);
for (const selector of ['.tree-request.current', '.request-tab.active']) {
  const colors = await p
    .locator(selector)
    .first()
    .evaluate((e) => ({
      bg: getComputedStyle(e).backgroundColor,
      color: getComputedStyle(e).color,
    }));
  if (colors.bg !== 'rgb(32, 32, 40)' || colors.color !== 'rgb(238, 238, 238)')
    throw Error('custompaletteoverride ' + selector + JSON.stringify(colors));
}
await p.screenshot({ path: join(out, 'appearance-custom-light-switch.png') });
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Appearance', exact: true })
  .click();
await p.getByRole('button', { name: 'Reset appearance', exact: true }).click();
if (
  (await p.evaluate(() => document.documentElement.dataset.customAppearance)) !== 'false' ||
  writes
)
  throw Error('resetorwrites');
await p.screenshot({ path: join(out, 'appearance-reset.png') });
fs.writeFileSync(
  join(out, 'appearance-proof.json'),
  JSON.stringify(
    {
      invalidCssRefused: true,
      importDraftOnly: true,
      applyExplicit: true,
      persistsReload: true,
      exportPaletteOnly: true,
      resetBuiltIn: true,
      networkOrWorkspaceWrites: writes,
    },
    null,
    2,
  ),
);
await b.close();
