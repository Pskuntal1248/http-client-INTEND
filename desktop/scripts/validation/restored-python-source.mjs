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
await p.getByLabel('Reviewed source snippet').fill('@app.get("/reviewed_only")\ndef users(): pass');
await p.getByLabel('Include reviewed source in model context').check();
await p.getByText('Model connection', { exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model', { exact: true }).fill('fixture-only');
await p.getByLabel('Ask assistant').fill('Explain the reviewed source');
await p.locator('.agent-composer .consent input').check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
const payload = await p.getByLabel('Exact model payload', { exact: true }).inputValue();
if (!payload.includes('/reviewed_only') || payload.includes('nonexistent_module'))
  throw Error('Unreviewed source disclosure');
await p.screenshot({ path: join(out, 'python-source-exact-review.png') });
await p.getByRole('button', { name: 'Decline model turn', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).waitFor();
fs.writeFileSync(
  join(out, 'python-source-results.json'),
  JSON.stringify({
    staticNoImports: true,
    exactReviewedSnippet: true,
    originalSourceExcluded: true,
    declineBeforeModel: true,
  }),
);
await b.close();
