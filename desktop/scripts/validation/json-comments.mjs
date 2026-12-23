import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Create a project', exact: false }).first().click();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
const body =
  '{\n// local comment only\n"name":"Comments fixture", /* omitted */ "url":"https://example.com/a/*literal*/"\n}';
await p.getByLabel('Request body').fill(body);
await p.getByLabel('Strip JSON comments before sending', { exact: false }).check();
await p.screenshot({ path: join(output, 'json-comments-compose.png'), fullPage: true });
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('complete'),
);
if (!(await p.locator('.response-view').innerText()).includes('Comments fixture'))
  throw Error('Comment JSON did not reach server');
if ((await p.locator('.response-view').innerText()).includes('local comment'))
  throw Error('Comment reached server');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(200);
const saved = JSON.parse(
  fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8'),
).requests.find((x) => x.id === 'create');
if (saved.body !== body || saved.jsonComments !== true) throw Error('Original body/mode lost');
await p.getByLabel('Request body').fill('{"broken":1,}');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.error-message')?.textContent?.includes('JSON comment body is invalid'),
);
fs.writeFileSync(
  join(output, 'json-comments-results.json'),
  JSON.stringify({
    javaCommentParser: true,
    rawEditorPreserved: true,
    modePersisted: true,
    invalidJsonNoSend: true,
  }),
);
await b.close();
