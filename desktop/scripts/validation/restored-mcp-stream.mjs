import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1500 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0,
  models = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command')) {
    const n = r.postDataJSON().command;
    if (n === 'mcp_send') sends++;
    if (n === 'ask_agent' || n === 'ai_workbench_send') models++;
  }
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'MCP', exact: true }).click();
await p.getByLabel('MCP endpoint').fill('http://127.0.0.1:4320/mcp-stream');
await p.getByLabel('MCP transport').selectOption('session-stream');
await p.getByLabel('MCP method').selectOption('initialize');
const prep = async () => {
  await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
  await p.getByLabel('Exact MCP payload').waitFor();
};
const send = async () => {
  await p.getByLabel('Approve exact MCP call').check();
  await p.getByRole('button', { name: 'Send this MCP call', exact: true }).click();
  await p.getByLabel('MCP result').waitFor();
};
await prep();
if (sends || fs.existsSync(join(out, 'mcp-session-wire.json'))) throw Error('preapprovaltraffic');
await p.getByRole('button', { name: 'Decline MCP call', exact: true }).click();
await prep();
await send();
if (sends !== 1 || !(await p.getByLabel('MCP result').inputValue()).includes('2025-03-26'))
  throw Error('initfailed');
await p.getByLabel('MCP method').selectOption('notifications/initialized');
await prep();
const payload = JSON.parse(await p.getByLabel('Exact MCP payload').inputValue());
if (payload.id || payload.method !== 'notifications/initialized') throw Error('notificationbad');
await p.getByRole('button', { name: 'Decline MCP call', exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mcp-stream-review.png') });
await send();
if (!(await p.getByLabel('MCP result').inputValue()).includes('ready')) throw Error('notready');
await p.getByLabel('MCP method').selectOption('tools/list');
await prep();
await send();
const wire = JSON.parse(fs.readFileSync(join(out, 'mcp-session-wire.json')));
if (wire.sid !== 'fixture-session' || wire.request.method !== 'tools/list' || sends !== 3 || models)
  throw Error('continuationbad');
if (!(await p.getByLabel('MCP result').inputValue()).includes('untrusted <script>literal</script>'))
  throw Error('notificationnotinert');
await p.getByLabel('MCP result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mcp-stream-result.png') });
await p.getByRole('button', { name: 'Forget local MCP session', exact: true }).click();
await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
await p.getByText(/MCP session endpoint\/key changed or absent/).waitFor();
if (sends !== 3 || (await p.getByLabel('Exact MCP payload').count())) throw Error('forgetbad');
await p.screenshot({ path: join(out, 'mcp-session-forgotten.png') });
await b.close();
