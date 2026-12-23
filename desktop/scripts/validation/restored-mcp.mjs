import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'mcp_send') sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'MCP', exact: true }).click();
await p.getByLabel('MCP endpoint').fill('http://127.0.0.1:4320/mcp');
await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
await p.getByLabel('Exact MCP payload').waitFor();
if (
  sends ||
  JSON.parse(await p.getByLabel('Exact MCP payload').inputValue()).method !== 'tools/list'
)
  throw Error('Preapproval traffic/payload');
await p.getByLabel('Approve exact MCP call').check();
await p.getByRole('button', { name: 'Send this MCP call', exact: true }).click();
await p.getByLabel('MCP result').waitFor();
if (!(await p.getByLabel('MCP result').inputValue()).includes('fixture-read') || sends !== 1)
  throw Error('MCP list failure');
await p.getByLabel('MCP method').selectOption('tools/call');
await p
  .getByLabel('MCP params')
  .fill(JSON.stringify({ name: 'fixture-read', arguments: { value: 'explicit-fixture' } }));
await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
await p.getByLabel('Exact MCP payload').waitFor();
await p.getByLabel('Approve exact MCP call').check();
await p.getByLabel('Exact MCP payload').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mcp-exact-review.png') });
await p.getByRole('button', { name: 'Send this MCP call', exact: true }).click();
await p.getByLabel('MCP result').waitFor();
if (
  !(await p.getByLabel('MCP result').inputValue()).includes('<script>literal</script>') ||
  sends !== 2
)
  throw Error('MCP tool failure');
await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
await p.getByLabel('Exact MCP payload').waitFor();
await p.getByRole('button', { name: 'Decline MCP call', exact: true }).click();
if (sends !== 2 || (await p.getByLabel('Exact MCP payload').count())) throw Error('Decline failed');
await b.close();
