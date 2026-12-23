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
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postData()?.includes('start_request')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.getByText('Create test or capture from this response', { exact: true }).click();
await p.getByLabel('Response action target').fill('/data/0/id');
await p.getByLabel('Response capture name').fill('captured_name');
await p.getByRole('button', { name: 'Prepare response capture draft', exact: true }).click();
const draft = JSON.parse(await p.getByLabel('Response capture draft').inputValue());
if (
  draft.key !== 'captured_name' ||
  draft.value !== '/data/0/id' ||
  draft.secret !== true ||
  JSON.stringify(draft).includes('INTEND Workspace') ||
  sends !== 1
)
  throw Error('Draftwrong/valuecopied/send');
await p.getByLabel('Response capture draft').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'response-capture-review.png') });
await p.getByRole('button', { name: 'Apply reviewed capture metadata', exact: true }).click();
if (sends !== 1) throw Error('Applysent');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(200);
const saved = JSON.parse(fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8'));
if (
  saved.requests[0].captures[0].value !== '/data/0/id' ||
  JSON.stringify(saved.requests[0].captures).includes('INTEND Workspace')
)
  throw Error('Notmetadataonly');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(500);
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/projects?captured={{captured_name}}');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(500);
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent.includes('complete'),
);
if (
  sends !== 3 ||
  fs.readFileSync(join(out, 'capture-wire.txt'), 'utf8') !== '/projects?captured=prj_001'
)
  throw Error('Implicitrequest/capturewire');
await p.screenshot({ path: join(out, 'response-capture-result.png') });
await b.close();
