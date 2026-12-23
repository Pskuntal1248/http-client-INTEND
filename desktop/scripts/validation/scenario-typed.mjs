import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1800, height: 1450 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Runner', exact: true }).click();
await p.getByRole('button', { name: 'Visual workflows', exact: true }).click();
await p.getByText('Definition, saved scenarios and run controls', { exact: true }).click();
const n = (id, type, onSuccess = '', onFailure = '') => ({
    id,
    type,
    onSuccess,
    onFailure,
    ...(['request', 'poll'].includes(type)
      ? { requestId: id, repeat: 1, retries: 0, delayMs: 0, bindings: [] }
      : {}),
  }),
  predicate = (source, pointer, expected) => ({ source, pointer, operator: 'equals', expected }),
  binding = (source, pointer, target, key, prefix = '') => ({
    source,
    pointer,
    target,
    key,
    prefix,
  });
const login = n('login', 'request', 'create', 'stop'),
  create = n('create', 'request', 'poll', 'stop'),
  poll = n('poll', 'poll', 'assert', 'stop'),
  assertion = n('assert', 'assert', 'done', 'stop'),
  stop = { ...n('stop', 'stop'), stopState: 'failed' },
  done = { ...n('done', 'stop'), stopState: 'passed' };
create.bindings = [binding('login', '/token', 'header', 'Authorization', 'Bearer ')];
poll.bindings = [binding('create', '/id', 'path', 'orderId')];
Object.assign(poll, {
  maxAttempts: 3,
  waitMs: 20,
  timeoutMs: 5000,
  predicate: predicate('poll', '/status', 'ready'),
});
assertion.predicate = predicate('poll', '/total', 49);
const plan = {
  version: 2,
  name: 'Order lifecycle',
  entry: 'login',
  maxSteps: 5,
  nodes: [login, create, poll, assertion, stop, done],
};
await p.getByLabel('Reusable graph definition').fill(JSON.stringify(plan, null, 2));
await p.getByLabel('Move node poll', { exact: true }).focus();
await p.keyboard.press('ArrowDown');
await p.getByRole('button', { name: 'Save graph definition locally', exact: true }).click();
await p
  .getByText('Definition saved locally; saving does not send requests.', { exact: true })
  .waitFor();
const savedLayout = JSON.parse(await p.getByLabel('Reusable graph definition').inputValue()).layout;
await p.getByRole('button', { name: 'Load saved graph definition', exact: true }).click();
await p.getByText('Saved definition loaded for review only.', { exact: true }).waitFor();
if (
  JSON.stringify(
    JSON.parse(await p.getByLabel('Reusable graph definition').inputValue()).layout,
  ) !== JSON.stringify(savedLayout)
)
  throw Error('Typed layout reload lost');
await p.getByLabel('Inspect node assert', { exact: true }).click();
await p.getByLabel('Predicate expected JSON').fill('49');
await p.getByLabel('Predicate JSON Pointer').focus();
await p.screenshot({ path: join(out, 'typed-assert-parameters-dark.png') });
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
const review = JSON.parse(await p.getByLabel('Exact graph execution review').inputValue());
if (
  review.nodeDestinations.length !== 3 ||
  review.maximumSends !== 5 ||
  review.scenario.nodes.length !== 6
)
  throw Error('Typed review incomplete');
await p.getByRole('button', { name: 'Cancel graph review', exact: true }).click();
if ((await (await fetch('http://127.0.0.1:4320/typed-traffic')).json()).posts !== 0)
  throw Error('Cancel sent');
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
await p.getByRole('button', { name: 'Start reviewed graph', exact: true }).click();
await p.waitForFunction(() =>
  document.body.textContent.includes('Graph state: failed. Attempts: 4.'),
);
let result = JSON.parse(await p.getByLabel('Graph execution report').textContent());
if (
  result.rows.length !== 6 ||
  result.rows[4].outcome !== 'failed' ||
  result.rows[5].node !== 'stop' ||
  JSON.stringify(result).includes('private-token')
)
  throw Error('Wrong real failure trace/privacy');
let traffic = await (await fetch('http://127.0.0.1:4320/typed-traffic')).json();
if (traffic.posts !== 2 || traffic.reads !== 2 || !traffic.header)
  throw Error('POSTreplay/poll/binding wrong');
await p.getByLabel('Workflow zoom').selectOption('0.8');
await p.locator('.graph-scenario').evaluate((e) => (e.scrollTop = 0));
await p.locator('.scenario-canvas-scroll').evaluate((e) => {
  e.scrollTop = 0;
  e.scrollLeft = 0;
});
await p.screenshot({ path: join(out, 'typed-workflow-failed-canvas-dark.png') });
await p.getByLabel('Inspect node assert', { exact: true }).click();
await p.screenshot({ path: join(out, 'typed-workflow-failure-detail-dark.png') });
await p.getByLabel('Predicate expected JSON').fill('54');
await p.getByLabel('Predicate JSON Pointer').focus();
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
await p.getByRole('button', { name: 'Review graph execution', exact: true }).click();
await p.getByRole('button', { name: 'Start reviewed graph', exact: true }).click();
await p.waitForFunction(() =>
  document.body.textContent.includes('Graph state: complete. Attempts: 4.'),
);
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.getByLabel('Inspect node poll', { exact: true }).click();
await p.screenshot({ path: join(out, 'typed-poll-detail-light.png') });
await p.getByLabel('Binding key 0').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'typed-binding-detail-light.png') });
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
await p.getByLabel('Inspect node create', { exact: true }).click();
await p.getByLabel('Binding prefix 0').fill('Bearer ');
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
await p.getByRole('button', { name: 'Add if node', exact: true }).click();
await p.getByLabel('Predicate JSON Pointer').fill('/status');
await p.getByLabel('Predicate expected JSON').fill('"ready"');
await p.getByLabel('Predicate JSON Pointer').focus();
await p.getByRole('button', { name: 'Close node details', exact: true }).click();
if (
  JSON.parse(await p.getByLabel('Reusable graph definition').inputValue()).nodes.at(-1).type !==
  'if'
)
  throw Error('Typed visual add/edit failed');
traffic = await (await fetch('http://127.0.0.1:4320/typed-traffic')).json();
if (traffic.posts !== 4 || traffic.reads !== 4) throw Error('Wrong success sends');
await b.close();
console.log(
  'PASS actualtypedlogin/createheaderbinding/pathbinding/bodypoll2reads/assertfailstop:noPOSTreplay,exactreviewcancel,successafterexpected54,4sendsperrun,metadataonly,real3panes.',
);
