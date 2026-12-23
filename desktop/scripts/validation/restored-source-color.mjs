import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  folder = join(out, 'source-fixture');
fs.mkdirSync(folder);
fs.writeFileSync(
  join(folder, 'users.py'),
  'from fastapi import FastAPI\napp = FastAPI()\n\n@app.get("/users")\ndef users():\n    return {"users": []}\n',
);
fs.writeFileSync(join(folder, 'secret.json'), 'private');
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
let remote = 0,
  sends = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command')) {
    const d = r.postDataJSON();
    if (d.command === 'ask_agent' || d.command === 'list_ai_models') remote++;
    if (d.command === 'start_request') sends++;
  }
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Toggle Assistant', exact: true }).click();
await p.getByRole('button', { name: 'Explorer', exact: true }).click();
await p.getByLabel('Local source folder').fill(folder);
await p.getByRole('button', { name: 'Open read-only folder', exact: true }).click();
await p.getByRole('button', { name: 'users.py', exact: true }).click();
await p.getByText('READ ONLY · Source not shared with AI', { exact: true }).waitFor();
if (await p.getByRole('button', { name: 'secret.json', exact: true }).count())
  throw Error('Secret-like file visible');
if (
  (await p.locator('.source-workspace .source-token-keyword').count()) < 2 ||
  (await p.locator('.source-workspace .source-token-string').count()) < 1
)
  throw Error('No lexical source tokens');
if (
  (await p.locator('.source-workspace>.code-preview pre').innerText()) !==
  fs.readFileSync(join(folder, 'users.py'), 'utf8')
)
  throw Error('Source text changed');
if (remote || sends) throw Error('Implicit traffic');
await p.screenshot({ path: join(out, 'workspace-source-dark.png') });
await p.getByRole('button', { name: 'Help write tests', exact: true }).click();
if (!(await p.getByLabel('Ask assistant').inputValue()).includes('suggest useful tests') || remote)
  throw Error('Suggestion inferred');
await p.getByRole('button', { name: 'Switch to light theme', exact: true }).click();
await p.waitForTimeout(500);
await p.screenshot({ path: join(out, 'workspace-source-light.png') });
await p.setViewportSize({ width: 900, height: 850 });
await p.screenshot({ path: join(out, 'workspace-narrow.png') });
const dock = await p.getByRole('complementary', { name: 'Assistant panel' }).boundingBox();
if (!dock || dock.width < 300 || dock.x < 400) throw Error('Narrow overlay incorrect');
await p.getByRole('button', { name: 'Close assistant', exact: true }).click();
if (await p.getByRole('complementary', { name: 'Assistant panel' }).count())
  throw Error('Dock did not close');
await p.getByRole('button', { name: 'Close source folder', exact: true }).click();
if (await p.getByRole('button', { name: 'Close source users.py', exact: true }).count())
  throw Error('Source tab retained after close');
await p.getByLabel('Request URL').waitFor();
if (remote || sends) throw Error('Unexpected traffic');
fs.writeFileSync(
  join(out, 'workspace-results.json'),
  JSON.stringify({
    sourceReadOnly: true,
    secretFilenameFiltered: true,
    zeroModelCalls: true,
    zeroSends: true,
    suggestionsFillOnly: true,
    narrowDismissible: true,
    closeClears: true,
  }),
);
await b.close();
