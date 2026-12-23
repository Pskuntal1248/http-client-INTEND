import { chromium } from 'playwright-core';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Send', exact: true }).click();
const detail = p.locator('.bug-report');
await detail.waitFor();
await detail.locator('summary').click();
await p.getByRole('button', { name: 'Review retained private reproduction', exact: true }).click();
await p.getByText('No exact request retained.', { exact: false }).waitFor();
if (sends !== 1) throw Error('Unexpected sends');
await p.locator('.request-privacy-options>summary').click();
await p.getByLabel('Retain private reproduction').check();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(900);
await p.locator('.bug-report summary').click();
await p.getByRole('button', { name: 'Review retained private reproduction', exact: true }).click();
await p.getByLabel('Private request snapshot', { exact: true }).waitFor();
const data = JSON.parse(
  await p.getByLabel('Private request snapshot', { exact: true }).inputValue(),
);
if (data.url !== 'http://127.0.0.1:4320/projects' || data.method !== 'GET' || data.response)
  throw Error('Wrong snapshot');
const download = p.getByRole('button', {
  name: 'Download reviewed private reproduction',
  exact: true,
});
if (!(await download.isDisabled())) throw Error('Download before approval');
await p.getByLabel('I reviewed this exact private snapshot', { exact: false }).check();
const ready = p.waitForEvent('download');
await download.click();
const d = await ready,
  path = join(out, 'PRIVATE-fixture-reproduction.py');
await d.saveAs(path);
const script = readFileSync(path, 'utf8');
if (!execFileSync('python3', [path], { encoding: 'utf8' }).includes('No traffic'))
  throw Error('Unexpected execution');
if (!execFileSync('python3', [path, '--send'], { encoding: 'utf8' }).includes('HTTP 200'))
  throw Error('Replay failed');
if (sends !== 2) throw Error('Prepare/download secretly sent');
await p.getByLabel('Private request snapshot', { exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'private-reproduction-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(600);
await p.screenshot({ path: join(out, 'private-reproduction-light.png') });
await p.getByRole('button', { name: 'Discard retained private snapshot', exact: true }).click();
await p.getByRole('button', { name: 'Review retained private reproduction', exact: true }).click();
await p.getByText('No exact request retained.', { exact: false }).waitFor();
if (sends !== 2) throw Error('Discard secretly sent');
await b.close();
