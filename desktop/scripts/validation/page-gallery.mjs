import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
const shot = async (n) => {
  await p.mouse.move(700, 20);
  await p.screenshot({ path: join(out, n + '.png') });
};
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(800);
await shot('requests');
await p.getByRole('button', { name: 'History', exact: true }).click();
await shot('history');
await p.getByRole('button', { name: 'Environments', exact: true }).click();
await shot('environments');
await p.getByRole('button', { name: 'Explorer', exact: true }).click();
const folder = join(out, 'sample-source');
fs.mkdirSync(folder);
fs.writeFileSync(
  join(folder, 'Projects.java'),
  'package demo;\n\nimport org.springframework.web.bind.annotation.*;\n\n@RestController\nclass Projects {\n  @GetMapping("/projects")\n  String projects() {\n    return "Sample local source";\n  }\n}',
);
await p.getByLabel('Local source folder').fill(folder);
await p.getByRole('button', { name: 'Open read-only folder', exact: true }).click();
await p.getByRole('button', { name: 'Projects.java', exact: true }).click();
await shot('source');
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
await p.getByLabel('Request notes').waitFor();
if (await p.locator('.source-viewer').isVisible()) throw Error('Right tools did not exit Source');
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await shot('runner');
await p.getByRole('button', { name: 'Visual workflows', exact: true }).click();
await p.getByRole('button', { name: 'Add visual node', exact: true }).click();
await p.getByRole('dialog', { name: 'Workflow node details', exact: true }).waitFor();
await shot('workflow-details');
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
await shot('workflows');
await p.getByRole('button', { name: 'Collections', exact: true }).click();
if (!(await p.locator('.agent-panel').isVisible()))
  await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
for (const tool of ['Docs', 'Captures', 'Security', 'AI']) {
  await p.getByRole('button', { name: 'Open ' + tool + ' panel', exact: true }).click();
  await shot(tool.toLowerCase());
}
await p.getByRole('button', { name: '+ New', exact: true }).click();
await shot('new-request');
await p.getByRole('button', { name: 'Close new request', exact: true }).click();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
await shot('settings');
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Appearance', exact: true })
  .click();
await p.getByLabel('Interface font', { exact: true }).waitFor();
await shot('settings-appearance');
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Privacy and storage', exact: true })
  .click();
await shot('settings-privacy');
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Account', exact: true })
  .click();
await p.getByRole('region', { name: 'Optional account', exact: true }).waitFor();
await shot('account');
await p.getByTitle('Close dialog', { exact: true }).click();
await p.locator('.project-switcher>button').click();
await p.getByRole('button', { name: 'Manage projects', exact: true }).click();
await shot('projects');
console.log('Gallery captured', out);
await b.close();
