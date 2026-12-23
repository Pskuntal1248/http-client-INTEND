import { renameRequest } from './request-actions.mjs';
import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const b = await chromium.launch({ headless: true });
for (const name of ['request', 'inspect', 'organize']) {
  const c = await b.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: { dir: process.env.INTEND_TEST_OUTPUT, size: { width: 1280, height: 800 } },
  });
  const p = await c.newPage();
  await p.addInitScript(
    (t) => sessionStorage.setItem('intend-dev-token', t),
    process.env.INTEND_DEV_TOKEN,
  );
  await p.goto('http://127.0.0.1:1420');
  await p.waitForTimeout(700);
  await p.getByTitle('Collapse sidebar').click();
  await p.addStyleTag({
    content:
      '.workflow-preview-launch{display:none!important}body:after{content:"ACTUAL DEVELOPMENT UI · LOCAL FIXTURE · NOT JAVA/NATIVE ACCEPTANCE";position:fixed;bottom:31px;right:20px;background:#222;color:#aaa;padding:5px 8px;font:8px monospace;z-index:100;pointer-events:none}',
  });
  await p.waitForTimeout(800);
  if (name === 'request') {
    await p.getByLabel('Request URL').focus();
    await p.getByRole('button', { name: 'Send', exact: true }).click();
    await p.waitForTimeout(1200);
    await p.getByRole('button', { name: 'Tests', exact: false }).last().click();
    await p.waitForTimeout(1000);
  }
  if (name === 'inspect') {
    await p.getByRole('button', { name: 'Send', exact: true }).click();
    await p.waitForTimeout(900);
    await p.getByLabel('Search response').fill('active');
    await p.waitForTimeout(1200);
    await p.getByLabel('Search response').fill('');
    await p.waitForTimeout(700);
  }
  if (name === 'organize') {
    await p.getByRole('button', { name: 'Create a project', exact: false }).first().click();
    await p.waitForTimeout(900);
    await renameRequest(p, 'Create demo project');
    await p.keyboard.press('Control+s');
    await p.waitForTimeout(900);
    await p.getByRole('button', { name: 'List projects', exact: false }).first().click();
    await p.waitForTimeout(700);
  }
  await p.screenshot({ path: join(process.env.INTEND_TEST_OUTPUT, name + '-poster.png') });
  const v = p.video();
  await c.close();
  fs.copyFileSync(await v.path(), join(process.env.INTEND_TEST_OUTPUT, name + '.webm'));
}
await b.close();
