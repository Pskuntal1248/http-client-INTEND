import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Explore GraphQL', exact: false }).first().click();
await p
  .getByRole('tablist', { name: 'Request editor', exact: true })
  .getByRole('tab', { name: 'Body', exact: true })
  .click();
const reports = [];
for (const theme of ['dark', 'light']) {
  if (theme === 'light') await p.getByLabel('Switch to light theme').click();
  for (const [label, value] of [
    ['Request body', 'query Visible { projects { id name } }'],
    ['GraphQL operation name', 'Visible'],
    ['GraphQL variables', '{"id":"visible-editor"}'],
  ]) {
    const field = p.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.focus();
    if (!(await field.evaluate((el) => document.activeElement === el)))
      throw Error('Focus failed ' + label);
    await field.press('End');
    await field.press(' ');
    await field.press('Backspace');
    if ((await field.inputValue()) !== value) throw Error('Editing failed ' + label);
    const state = await field.evaluate((el) => {
      const a = el.getBoundingClientRect(),
        b = el.closest('.request-editor').getBoundingClientRect(),
        s = getComputedStyle(el);
      return {
        inside: a.top >= b.top && a.bottom <= b.bottom,
        outline: s.outlineStyle,
        width: s.outlineWidth,
      };
    });
    if (!state.inside || state.outline === 'none' || state.width === '0px')
      throw Error('Clipped or no focus ' + label + JSON.stringify(state));
  }
  await p.getByLabel('Request body').focus();
  await p.locator('.request-editor').evaluate((el) => (el.scrollTop = 0));
  await p.waitForTimeout(250);
  reports.push(
    await p.locator('.request-editor').evaluate((el) => ({
      theme: document.documentElement.dataset.theme,
      scroll: el.scrollTop,
      height: el.clientHeight,
      scrollHeight: el.scrollHeight,
      fields: [...el.querySelectorAll('textarea,input')].map((x) => {
        const c = getComputedStyle(x),
          r = x.getBoundingClientRect();
        return {
          label: x.getAttribute('aria-label'),
          value: x.value,
          color: c.color,
          bg: c.backgroundColor,
          fill: c.webkitTextFillColor,
          font: c.font,
          height: r.height,
          top: r.top,
          padding: c.padding,
          visibility: c.visibility,
          opacity: c.opacity,
        };
      }),
    })),
  );
  await p.screenshot({ path: join(output, `graphql-editor-${theme}.png`), fullPage: true });
}
await p.setViewportSize({ width: 1100, height: 720 });
await p.getByLabel('GraphQL variables').fill('{"id":"short-viewport"}');
await p.getByLabel('GraphQL variables').focus();
const split = p.getByRole('separator', { name: 'Resize request and response', exact: true });
await split.focus();
for (let i = 0; i < 9; i++) await split.press('ArrowUp');
for (const label of ['Request body', 'GraphQL operation name', 'GraphQL variables']) {
  const field = p.getByLabel(label, { exact: true });
  await field.focus();
  await field.scrollIntoViewIfNeeded();
  if (!(await field.isVisible()) || !(await field.evaluate((el) => document.activeElement === el)))
    throw Error('Short resized field unreachable ' + label);
}
await p.screenshot({ path: join(output, 'graphql-editor-short-resized.png'), fullPage: true });
await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
await p.getByRole('button', { name: 'Explore GraphQL', exact: false }).first().click();
await p.getByLabel('GraphQL variables').focus();
if ((await p.getByLabel('GraphQL variables').inputValue()) !== '{"id":"short-viewport"}')
  throw Error('Request switch lost variables');
await split.dblclick();
await p.getByLabel('Request body').focus();
await p.getByLabel('Request body').scrollIntoViewIfNeeded();
if (!(await p.getByLabel('Request body').isVisible())) throw Error('Reset made query unreachable');
await p.screenshot({
  path: join(output, 'graphql-editor-short-query-focused.png'),
  fullPage: true,
});
p.on('dialog', (d) => d.accept());
await p.getByRole('button', { name: 'INTEND Development LOCAL PROJECT', exact: true }).click();
await p.getByRole('button', { name: 'Manage projects', exact: true }).click();
await p.getByLabel('New project name').fill('Editor isolation');
await p.getByRole('button', { name: 'Create local project', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.workspace-bar')?.textContent?.includes('Editor isolation'),
);
if (await p.getByLabel('GraphQL variables', { exact: true }).count())
  throw Error('Old editor leaked across project');
reports.push({
  shortViewport: true,
  manualSplitterResize: true,
  fieldsReachable: true,
  requestSwitchPreserved: true,
  projectSwitchCleared: true,
});
fs.writeFileSync(join(output, 'graphql-editor-metrics.json'), JSON.stringify(reports, null, 2));
console.log(JSON.stringify(reports, null, 2));
await b.close();
