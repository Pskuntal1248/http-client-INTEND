import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 940 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.locator('.project-switcher>button').click();
await p.getByRole('button', { name: 'Workspace home', exact: true }).click();
await p.getByRole('heading', { name: 'Workspace home' }).waitFor();
await p.getByRole('heading', { name: 'Opening local workspace...' }).waitFor({ state: 'detached' });
await p.screenshot({ path: join(out, 'home.png') });
await p.getByRole('button', { name: 'New request', exact: true }).click();
await p.getByRole('dialog', { name: 'Create request' }).waitFor();
await p.screenshot({ path: join(out, 'new.png') });
await p.getByRole('button', { name: 'Server-sent events Receive a live event stream' }).click();
await p.getByRole('button', { name: 'Create request', exact: true }).click();
if (!(await p.getByLabel('Protocol', { exact: true }).innerText()).includes('SSE'))
  throw Error('New protocol not retained');
if (await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).count())
  throw Error('SSE body tab');
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/events');
await p.getByRole('button', { name: 'Connect', exact: true }).click();
await p.locator('.sse-events').waitFor();
await p.getByRole('button', { name: 'Inspect event 1' }).click();
if (!(await p.getByLabel('Selected event payload').innerText()).includes('prj_001'))
  throw Error('SSE selected payload');
await p.screenshot({ path: join(out, 'sse.png') });
await p.getByLabel('Search response').fill('absent-no-match');
await p.getByText('No events match this search.').waitFor();
await p.getByLabel('Search response').fill('');
await p.getByRole('button', { name: 'Raw stream', exact: true }).click();
if (!(await p.locator('.stream-output').innerText()).includes('event: project'))
  throw Error('Raw stream');
await p.getByRole('button', { name: 'Event list', exact: true }).click();
await p
  .locator('.collection-tree')
  .getByRole('button', { name: 'List projects', exact: false })
  .first()
  .click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(800);
if (!(await p.locator('.response-view').innerText()).includes('INTEND Workspace'))
  throw Error('HTTP result');
await p.screenshot({ path: join(out, 'http.png') });
await p.getByLabel('Request URL').fill('http://127.0.0.1:1/unreachable');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByRole('heading', { name: 'Request failed', exact: true }).waitFor();
await p.getByRole('button', { name: 'Check URL and parameters', exact: true }).click();
if ((await p.locator('.request-editor').evaluate((e) => e.getBoundingClientRect().height)) < 70)
  throw Error('Recovery setup hidden');
await p.screenshot({ path: join(out, 'error.png') });
await p.getByLabel('Request URL').fill('{{BASE_URL}}/projects');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(800);
if (!(await p.locator('.response-view').innerText()).includes('INTEND Workspace'))
  throw Error('Error recovery');
await p.locator('.project-switcher>button').click();
await p.getByRole('button', { name: 'Workspace home', exact: true }).click();
await p.getByRole('heading', { name: 'Workspace home' }).waitFor();
await p.keyboard.press('Control+k');
await p.getByRole('textbox', { name: 'Find item', exact: true }).fill('Project events');
await p
  .locator('.quick-results')
  .getByRole('button', { name: 'SSE Project events Realtime' })
  .click();
await p.getByRole('button', { name: 'Connect', exact: true }).waitFor();
await p.keyboard.press('Control+k');
await p.keyboard.press('Escape');
if (await p.getByRole('dialog', { name: 'Go to request or destination' }).count())
  throw Error('Search Escape failed');
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
await p.locator('.right-tool-host').getByLabel('Request notes').fill('Scoped documentation');
await p.locator('.right-tool-host').evaluate((e) => (e.scrollTop = 0));
await p.screenshot({ path: join(out, 'right-docs.png') });
await p.getByRole('button', { name: 'Open AI panel', exact: true }).click();
const before = await p
  .locator('.section-explorer')
  .evaluate((e) => e.getBoundingClientRect().width);
await p.getByRole('separator', { name: 'Resize collection explorer' }).focus();
await p.keyboard.press('ArrowRight');
const after = await p.locator('.section-explorer').evaluate((e) => e.getBoundingClientRect().width);
if (after <= before) throw Error('Explorer split did not move');
await p.getByRole('button', { name: 'Explain this request', exact: true }).focus();
await p.mouse.move(700, 45);
await p.screenshot({ path: join(out, 'three-pane.png') });
const split = await p.getByRole('separator', { name: 'Resize collection explorer' }).boundingBox();
await p.mouse.move(split.x + split.width / 2, split.y + split.height / 2);
await p.mouse.down();
await p.mouse.move(split.x + split.width / 2 + 40, split.y + split.height / 2, { steps: 8 });
await p.mouse.up();
const dragged = await p
  .locator('.section-explorer')
  .evaluate((e) => e.getBoundingClientRect().width);
if (dragged <= after) throw Error('Explorer pointer drag did not move');
await p.getByRole('separator', { name: 'Resize collection explorer' }).dblclick();
await p.getByLabel('Request URL').focus();
await p.setViewportSize({ width: 1100, height: 820 });
await p.screenshot({ path: join(out, 'narrow.png') });
await p.setViewportSize({ width: 1440, height: 940 });
const centerBefore = await p
  .locator('.editor-workspace')
  .evaluate((e) => e.getBoundingClientRect().width);
const savedUrl = await p.getByLabel('Request URL').inputValue();
await p.getByRole('button', { name: 'Collapse left sidebar', exact: true }).click();
if (await p.locator('.section-explorer').isVisible()) throw Error('Left not collapsed');
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
if (await p.locator('.agent-panel').isVisible()) throw Error('Right not collapsed');
const centerAfter = await p
  .locator('.editor-workspace')
  .evaluate((e) => e.getBoundingClientRect().width);
if (centerAfter < centerBefore + 400) throw Error('Center did not expand');
await p.screenshot({ path: join(out, 'both-collapsed.png') });
await p.getByRole('button', { name: 'Expand left sidebar', exact: true }).click();
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
if ((await p.getByLabel('Request URL').inputValue()) !== savedUrl)
  throw Error('Collapse lost request');
await p.getByRole('button', { name: 'Open Docs panel', exact: true }).click();
if ((await p.getByLabel('Request notes').inputValue()) !== 'Scoped documentation')
  throw Error('Notes lost');
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
if ((await p.getByLabel('Request notes').inputValue()) !== 'Scoped documentation')
  throw Error('Collapse lost docs');
await p.getByRole('button', { name: 'Open AI panel', exact: true }).click();
await p.mouse.move(700, 45);
await p.getByRole('button', { name: 'Explain this request', exact: true }).focus();
await p.screenshot({ path: join(out, 'neutral-expanded.png') });
await p.getByRole('button', { name: 'Switch to light theme', exact: true }).click();
await p.waitForTimeout(300);
console.log(
  'LIGHT CHECK',
  await p.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    custom: document.documentElement.dataset.customAppearance,
    selected: [
      ...document.querySelectorAll(
        '.tree-request.current,.request-tab.active,.rail>button.selected',
      ),
    ].map((e) => ({
      cls: e.className,
      bg: getComputedStyle(e).backgroundColor,
      fg: getComputedStyle(e).color,
      tag: e.tagName,
    })),
  })),
);
await p.screenshot({ path: join(out, 'light.png') });
if (errors.length) throw Error(errors.join(';'));
fs.writeFileSync(
  join(out, 'workbench-ux.json'),
  JSON.stringify(
    {
      passed: [
        'actual home',
        'new SSE draft',
        'protocol specific tabs',
        'received SSE parse/detail/search/raw',
        'HTTP response',
        'network failure and recovery',
        'return home',
      ],
      errors,
    },
    null,
    2,
  ),
);
console.log('PASS workbench UX', out);
await b.close();
