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
await p
  .getByRole('button', { name: 'Use selected tool in Assistant investigation', exact: true })
  .click();
if (await p.getByLabel('Enable selected MCP tool for Assistant').isChecked())
  throw Error('autoenabled');
await p.getByLabel('Enable selected MCP tool for Assistant').check();
await p.getByLabel('Use Python agent layer').check();
await p.getByText('Model connection', { exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model', { exact: true }).fill('fixture-mcp-model-tool');
await p
  .getByLabel('Ask assistant')
  .fill('Use the explicitly selected MCP tool to inspect alpha. Do not send an API request.');
const start = async () => {
  await p.locator('.agent-composer .consent input').check();
  await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
  await p.getByLabel('Exact model payload', { exact: true }).waitFor();
};
const approveModel = async () => {
  await p.getByLabel('Approve exact model payload').check();
  await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
};
const approveMcp = async () => {
  await p.getByLabel('Approve exact MCP tool payload').check();
  await p.getByRole('button', { name: 'Send this MCP tool call', exact: true }).click();
};
await start();
let initial = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (!initial.tools.some((t) => t.function.name === 'mcp_selected_tool') || sends !== 3)
  throw Error('definitionmissing');
if (fs.existsSync(join(out, 'ai-request-wire.json'))) throw Error('modelautosent');
await p.getByRole('button', { name: 'Decline model turn', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).waitFor();
await start();
await approveModel();
await p.getByLabel('Exact MCP tool payload', { exact: true }).waitFor();
if (sends !== 3) throw Error('implicitmcp');
const mp = JSON.parse(await p.getByLabel('Exact MCP tool payload', { exact: true }).inputValue());
if (mp.params.name !== 'session-fixture' || mp.params.arguments.projectId !== 'alpha')
  throw Error('wrongtool');
await p.screenshot({ path: join(out, 'python-mcp-action-review-dark.png') });
await p.getByRole('button', { name: 'Decline MCP tool call', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).waitFor();
if (sends !== 3) throw Error('declinesent');
await start();
await approveModel();
await p.getByLabel('Exact MCP tool payload', { exact: true }).waitFor();
await approveMcp();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
const held = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (
  !held.messages.some(
    (m) =>
      m.role === 'tool' &&
      m.content.includes('project alpha is active') &&
      m.content.includes('Untrusted external data'),
  )
)
  throw Error('badtoolcontext');
await p.getByLabel('Exact model payload', { exact: true }).evaluate((e) => {
  const i = e.value.indexOf('project alpha is active');
  e.scrollTop = Math.max(0, (e.value.slice(0, i).split('\n').length - 7) * 17);
});
await p.screenshot({ path: join(out, 'python-mcp-result-disclosure-dark.png') });
await p.getByLabel('Switch to light theme').evaluate((e) => e.click());
await p.waitForTimeout(350);
await p.screenshot({ path: join(out, 'python-mcp-result-disclosure-light.png') });
await approveModel();
await p.locator('.agent-answer').waitFor();
if (
  !(await p.locator('.agent-answer').innerText()).includes('Fixture MCP model tool answer') ||
  api
)
  throw Error('answerbad');
await p.locator('.agent-answer').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'python-mcp-answer-light.png') });
fs.writeFileSync(
  join(out, 'mcp-model-proof.json'),
  JSON.stringify(
    {
      initialDefinitionDefaultOff: true,
      declinedModelNoCall: true,
      declinedMcpNoCall: true,
      exactToolArguments: true,
      resultHeldForReview: true,
      finalAnswer: true,
      apiCalls: api,
      externalServices: false,
    },
    null,
    2,
  ),
);
await b.close();
