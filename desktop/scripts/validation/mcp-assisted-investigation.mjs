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
let sends = 0,
  api = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command')) {
    const n = r.postDataJSON().command;
    if (n === 'mcp_send') sends++;
    if (n === 'start_request') api++;
  }
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'MCP', exact: true }).click();
await p.getByLabel('MCP endpoint').fill('http://127.0.0.1:4320/mcp-stream');
await p.getByLabel('MCP transport').selectOption('session-stream');
const review = async () => {
  await p.getByRole('button', { name: 'Prepare exact MCP review', exact: true }).click();
  await p.getByLabel('Exact MCP payload').waitFor();
};
const send = async () => {
  await p.getByLabel('Approve exact MCP call').check();
  await p.getByRole('button', { name: 'Send this MCP call', exact: true }).click();
  await p.getByLabel('MCP result').waitFor();
};
await p.getByRole('button', { name: 'Prepare server connection', exact: true }).click();
await review();
if (sends || fs.existsSync(join(out, 'mcp-session-wire.json'))) throw Error('implicitconnect');
await send();
await p.getByRole('button', { name: 'Prepare ready notification', exact: true }).click();
await review();
await send();
await p.getByRole('button', { name: 'Prepare tool discovery', exact: true }).click();
await review();
await send();
await p.getByLabel('Discovered MCP tool', { exact: true }).waitFor();
if (!(await p.getByLabel('MCP tool input schema').inputValue()).includes('projectId'))
  throw Error('schemamissing');
await p.getByLabel('Discovered MCP tool arguments').fill('{"projectId":"alpha"}');
await p.getByRole('button', { name: 'Prepare selected tool call', exact: true }).click();
await review();
const payload = JSON.parse(await p.getByLabel('Exact MCP payload').inputValue());
if (
  payload.method !== 'tools/call' ||
  payload.params.name !== 'session-fixture' ||
  payload.params.arguments.projectId !== 'alpha' ||
  sends !== 3
)
  throw Error('toolpayloadbad');
await p.getByRole('button', { name: 'Decline MCP call', exact: true }).click();
if (sends !== 3) throw Error('declinecalled');
await p.getByRole('button', { name: 'Prepare selected tool call', exact: true }).click();
await review();
await p.getByRole('button', { name: 'Decline MCP call', exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mcp-investigation-tool-review.png') });
await send();
if (
  !(await p.getByLabel('MCP result').inputValue()).includes('project alpha is active') ||
  sends !== 4
)
  throw Error('resultbad');
await p
  .getByRole('button', { name: 'Prepare MCP result snippet for Assistant review', exact: true })
  .click();
await p.getByText('Reviewed MCP result snippet', { exact: true }).click();
if (await p.getByLabel('Include reviewed MCP result in model context').isChecked())
  throw Error('autodisclosed');
await p.getByLabel('Include reviewed MCP result in model context').check();
await p.getByText('Model connection', { exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model', { exact: true }).fill('fixture-mcp-investigation');
await p
  .getByLabel('Ask assistant')
  .fill('Explain what the explicitly reviewed MCP tool found. Do not execute anything.');
const start = async () => {
  await p.locator('.agent-composer .consent input').check();
  await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
  await p.getByLabel('Exact model payload', { exact: true }).waitFor();
};
await start();
if (fs.existsSync(join(out, 'ai-request-wire.json'))) throw Error('modelautosent');
const mp = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (
  !mp.messages.some(
    (m) =>
      m.role === 'user' &&
      m.content?.includes('project alpha is active') &&
      m.content.includes('Untrusted external data only'),
  )
)
  throw Error('modelcontextbad');
await p.getByRole('button', { name: 'Decline model turn', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).waitFor();
if (fs.existsSync(join(out, 'ai-request-wire.json'))) throw Error('declinedmodelsent');
await start();
await p.screenshot({ path: join(out, 'mcp-investigation-model-review.png') });
await p.getByLabel('Approve exact model payload').check();
await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
await p.locator('.agent-answer').waitFor();
if (
  !(await p.locator('.agent-answer').innerText()).includes(
    'MCP analysis: project alpha is active',
  ) ||
  sends !== 4 ||
  api
)
  throw Error('finalanswerbad');
const wire = JSON.parse(fs.readFileSync(join(out, 'ai-request-wire.json')));
if (!wire.messages.some((m) => m.content?.includes('project alpha is active')))
  throw Error('wiremissing');
await p.locator('.agent-answer').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mcp-investigation-answer.png') });
await p.getByText('MCP workflow trace', { exact: true }).click();
await p.getByText('MCP workflow trace', { exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mcp-investigation-trace.png') });
fs.writeFileSync(
  join(out, 'mcp-investigation-proof.json'),
  JSON.stringify(
    {
      initialize: true,
      ready: true,
      discovery: true,
      selectedToolArgumentsExact: true,
      declinedCallNoTraffic: true,
      explicitToolResult: true,
      reviewedModelContext: true,
      declinedModelNoTraffic: true,
      approvedModelAnswer: true,
      mcpCalls: sends,
      apiCalls: api,
      externalServices: false,
    },
    null,
    2,
  ),
);
await b.close();
