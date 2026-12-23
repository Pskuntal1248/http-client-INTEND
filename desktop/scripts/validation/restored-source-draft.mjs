import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  folder = join(out, 'source-fixture');
fs.mkdirSync(folder);
fs.writeFileSync(
  join(folder, 'users.py'),
  'import nonexistent_module\n@app.get("/users")\ndef users():\n    return []\n',
);
const b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let effects = 0;
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['ask_agent', 'start_request', 'list_ai_models'].includes(r.postDataJSON()?.command)
  )
    effects++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Explorer', exact: true }).click();
await p.getByLabel('Local source folder').fill(folder);
await p.getByRole('button', { name: 'Open read-only folder', exact: true }).click();
await p.getByRole('button', { name: 'users.py', exact: true }).click();
await p.getByRole('button', { name: 'Prepare source snippet review', exact: true }).click();
await p
  .getByText('Source snippet, reviewed folder and local Python analysis', { exact: true })
  .click();
await p.getByRole('button', { name: 'Analyze locally with Python', exact: true }).click();
await p.locator('.source-review pre').filter({ hasText: 'python-static-source-v1' }).waitFor();
const analysis = JSON.parse(await p.locator('.source-review pre').innerText());
if (analysis.routes[0].path !== '/users' || analysis.modelCalls !== 0)
  throw Error('Static analysis wrong');
await p.locator('.source-review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'python-source-analysis.png') });
await p.getByLabel('Source draft base URL').fill('http://127.0.0.1:4320');
await p.getByRole('button', { name: 'Prepare GET /users request draft', exact: true }).click();
await p.getByLabel('Source request draft').waitFor();
const draft = JSON.parse(await p.getByLabel('Source request draft').inputValue());
if (draft.url !== 'http://127.0.0.1:4320/users') throw Error('Draft URL wrong');
await p.getByLabel('Source request draft').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'source-request-draft.png') });
await p.getByRole('button', { name: 'Add reviewed source draft to editor', exact: true }).click();
if ((await p.getByLabel('Request URL').inputValue()) !== draft.url)
  throw Error('Editor draft differs');
await p.keyboard.press('Control+s');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'GET /users', exact: false }).first().click();
if ((await p.getByLabel('Request URL').inputValue()) !== draft.url) throw Error('Saved draft lost');
if (effects) throw Error('Implicit source draft traffic');
fs.writeFileSync(
  join(out, 'source-draft-results.json'),
  JSON.stringify({ explicitBase: true, reviewBeforeAdd: true, savedReload: true }),
);
await b.close();
