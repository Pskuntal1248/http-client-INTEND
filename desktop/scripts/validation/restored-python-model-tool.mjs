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
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
await p.getByLabel('Enable Python Assistant inspection tool').check();
await p.getByText('Model connection', { exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model', { exact: true }).fill('fixture-python-tool');
await p.getByLabel('Ask assistant').fill('Inspect the selected fixture flags locally');
const investigate = async () => {
  await p.locator('.agent-composer .consent input').check();
  await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
  await p.getByLabel('Exact model payload', { exact: true }).waitFor();
};
const approve = async () => {
  await p.getByLabel('Approve exact model payload').check();
  await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
};
await investigate();
let payload = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
if (!payload.tools.some((t) => t.function.name === 'python_inspect_api'))
  throw Error('toolmissing');
if (fs.existsSync(join(out, 'ai-request-wire.json'))) throw Error('preapprovalwire');
await approve();
await p.waitForFunction(() => {
  const t = document.querySelector('[aria-label="Exact model payload"]');
  return t && JSON.parse(t.value).messages.some((m) => m.role === 'tool');
});
payload = JSON.parse(await p.getByLabel('Exact model payload', { exact: true }).inputValue());
const report = JSON.parse(payload.messages.find((m) => m.role === 'tool').content);
if (
  report.engine !== 'python-local-api-inspection-v1' ||
  report.modelCalls !== 0 ||
  report.requestsSent !== 0 ||
  report.observed !== null
)
  throw Error('projectionbad');
const wire = JSON.parse(fs.readFileSync(join(out, 'ai-request-wire.json')));
if (wire.messages.some((m) => m.role === 'tool')) throw Error('continuationautosent');
await p.screenshot({ path: join(out, 'python-tool-continuation-review.png') });
await p.getByRole('button', { name: 'Decline model turn', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).waitFor();
await investigate();
await approve();
await p.waitForFunction(() => {
  const t = document.querySelector('[aria-label="Exact model payload"]');
  return t && JSON.parse(t.value).messages.some((m) => m.role === 'tool');
});
await approve();
await p.locator('.agent-answer').waitFor();
await p.getByText('Investigation trace (1 tools)', { exact: true }).click();
await p.locator('.tool-step').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'python-tool-trace.png') });
if (!(await p.locator('.tool-step').innerText()).includes('python-local-api-inspection-v1'))
  throw Error('tracemissing');
await b.close();
