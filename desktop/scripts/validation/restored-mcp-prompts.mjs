import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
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
let sends = 0,
  models = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command')) {
    const name = r.postDataJSON().command;
    if (name === 'mcp_send') sends++;
    if (name.startsWith('assistant_') && name.includes('send')) models++;
  }
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'MCP', exact: true }).click();
await p.getByLabel('MCP endpoint').fill('http://127.0.0.1:4320/mcp');
await p.getByLabel('MCP method').selectOption('prompts/list');
await p.getByLabel('MCP params').fill('{"cursor":"fixture-cursor"}');
await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
await p.getByLabel('Exact MCP payload').waitFor();
if (sends || fs.existsSync(join(out, 'mcp-resource-wire.json'))) throw Error('Reviewexecuted');
await p.getByRole('button', { name: 'Decline MCP call', exact: true }).click();
if (sends) throw Error('Declineexecuted');
await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
await p.getByLabel('Exact MCP payload').waitFor();
await p.getByLabel('Approve exact MCP call').check();
await p.getByRole('button', { name: 'Send this MCP call', exact: true }).click();
await p.getByLabel('MCP result').waitFor();
if (!(await p.getByLabel('MCP result').inputValue()).includes('prompt-next') || sends !== 1)
  throw Error('Listbad');
await p.getByLabel('MCP method').selectOption('prompts/get');
await p
  .getByLabel('MCP params')
  .fill('{"name":"fixture-review","arguments":{"code":"private fixture-code"}}');
await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
await p.getByLabel('Exact MCP payload').waitFor();
await p.getByRole('button', { name: 'Decline MCP call', exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mcp-prompt-review.png') });
await p.getByLabel('Approve exact MCP call').check();
await p.getByRole('button', { name: 'Send this MCP call', exact: true }).click();
await p.getByLabel('MCP result').waitFor();
if (
  !(await p.getByLabel('MCP result').inputValue()).includes('<script>literal</script>') ||
  sends !== 2 ||
  models
)
  throw Error('Readbad');
const wire = JSON.parse(fs.readFileSync(join(out, 'mcp-resource-wire.json')));
if (wire.params.name !== 'fixture-review' || wire.params.arguments.code !== 'private fixture-code')
  throw Error('URIchanged');
await p
  .getByText('Call complete. No further call executed.', { exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mcp-prompt-result.png') });
await b.close();
