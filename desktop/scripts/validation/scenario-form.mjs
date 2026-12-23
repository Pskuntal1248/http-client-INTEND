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
  if (r.url().endsWith('/command') && /workflow_start|start_request/.test(r.postData() || ''))
    sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/projects');
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByText('Workflow editor', { exact: true }).click();
const plan = {
  version: 1,
  name: 'Form scenario fixture',
  entry: 'first',
  maxSteps: 5,
  nodes: [
    {
      id: 'first',
      requestId: 'list',
      repeat: 1,
      retries: 0,
      delayMs: 0,
      onSuccess: '',
      onFailure: '',
      condition: { kind: 'always' },
    },
  ],
};
await p.getByLabel('Reusable graph definition').fill(JSON.stringify(plan, null, 2));
await p.getByText('Structured scenario fields (no canvas)', { exact: true }).click();
await p.getByRole('button', { name: 'Add scenario node', exact: true }).click();
await p.getByLabel('onSuccess first', { exact: true }).selectOption('node1');
await p.getByLabel('Node request node1', { exact: true }).selectOption('list');
await p.getByLabel('Node condition node1', { exact: true }).selectOption('previous-status');
await p.getByLabel('repeat node1', { exact: true }).fill('2');
await p.getByLabel('Node ID node1', { exact: true }).fill('second');
await p.getByLabel('Node ID node1', { exact: true }).press('Tab');
let edited = JSON.parse(await p.getByLabel('Reusable graph definition').inputValue());
if (
  edited.nodes[0].onSuccess !== 'second' ||
  edited.nodes[1].id !== 'second' ||
  edited.nodes[1].repeat !== 2 ||
  edited.nodes[1].requestId !== 'list' ||
  sends
)
  throw Error('Structured edits wrong/traffic');
await p.getByRole('button', { name: 'Remove node second', exact: true }).click();
await p
  .getByText('Error: Change entry and incoming edges before removing this node', { exact: true })
  .waitFor();
await p.getByRole('group', { name: 'Scenario node second', exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'scenario-form-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'scenario-form-light.png') });
await p.getByText('Structured scenario fields (no canvas)', { exact: true }).click();
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
await p.getByRole('heading', { name: 'Review graph execution', exact: true }).waitFor();
const review = JSON.parse(await p.getByLabel('Exact graph execution review').inputValue());
if (review.scenario.nodes[1].id !== 'second' || review.nodeDestinations.length !== 2 || sends)
  throw Error('Review lost form');
await p.getByRole('button', { name: 'Cancel graph review', exact: true }).click();
if (sends) throw Error('Cancel sent');
fs.writeFileSync(
  join(out, 'scenario-form-results.json'),
  JSON.stringify({
    structuredFields: true,
    atomicRenameReferences: true,
    incomingRemovalBlocked: true,
    exactBackendReview: true,
    noTraffic: true,
  }),
);
await b.close();
