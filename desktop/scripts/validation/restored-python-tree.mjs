import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  folder = join(out, 'tree-fixture');
fs.mkdirSync(folder);
fs.writeFileSync(
  join(folder, 'users.py'),
  'import nonexistent_module\n@app.get("/users")\ndef users():\n    return []\n',
);
fs.writeFileSync(
  join(folder, 'items.py'),
  '@app.post("/items")\ndef make():\n    return {}\n@app.get("/users")\ndef users_again():\n    return []\n',
);
fs.writeFileSync(
  join(folder, 'routers.py'),
  'from fastapi import APIRouter\nrouter = APIRouter(prefix="/api")\n@router.get("/widgets")\ndef widgets():\n    return []\napp.include_router(router, prefix="/v1")\napp.include_router(router, prefix="/v2")\n',
);
fs.writeFileSync(join(folder, 'notes.txt'), 'not python');
const b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1100 } });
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
await p.getByRole('button', { name: 'Analyze reviewed folder with Python', exact: true }).click();
await p.locator('.source-review pre').filter({ hasText: 'python-static-source-tree-v1' }).waitFor();
const report = JSON.parse(
  await p
    .locator('.source-review pre')
    .filter({ hasText: 'python-static-source-tree-v1' })
    .innerText(),
);
if (report.filesAnalyzed !== 3 || report.routes.length !== 4 || report.duplicates.length !== 1)
  throw Error('Tree analysis wrong: ' + JSON.stringify(report));
const keys = report.routes.map((r) => r.method + ' ' + r.path + ' ' + r.file).sort();
if (
  keys.join('|') !==
    'GET /users items.py|GET /users users.py|GET /v1/api/widgets routers.py|POST /items items.py' ||
  !report.routes
    .find((r) => r.path === '/v1/api/widgets')
    .confidence.includes('resolved literal router prefix') ||
  !report.routes
    .find((r) => r.path === '/v1/api/widgets')
    .confidence.includes('first reviewed include only') ||
  report.duplicates[0].path !== '/users' ||
  report.modelCalls !== 0 ||
  report.requestsSent !== 0
)
  throw Error('Tree report fields wrong: ' + keys);
if (JSON.stringify(report).includes('nonexistent_module')) throw Error('Import executed or leaked');
await p.locator('.source-tree-analysis').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'python-tree-analysis-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.locator('.source-tree-analysis').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'python-tree-analysis-light.png') });
await p.getByLabel('Switch to dark theme').click();
await p.getByLabel('Folder draft base URL').fill('http://127.0.0.1:4320');
await p.getByRole('button', { name: 'Prepare POST /items request draft', exact: true }).click();
await p.getByLabel('Source request draft').waitFor();
await p.getByRole('button', { name: 'Add reviewed source draft to editor', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('input[aria-label="Request URL"]')?.value.includes('/items'),
);
await p.getByLabel('Include reviewed folder analysis in model context').check();
await p.getByText('Model connection', { exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model', { exact: true }).fill('fixture-only');
await p.getByLabel('Ask assistant').fill('Summarize the reviewed folder analysis');
await p.locator('.agent-composer .consent input').check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
await p.getByLabel('Exact model payload', { exact: true }).waitFor();
const payload = await p.getByLabel('Exact model payload', { exact: true }).inputValue();
if (!payload.includes('python-static-source-tree-v1') || !payload.includes('/users'))
  throw Error('Reviewed folder analysis missing from exact payload');
if (payload.includes('not python')) throw Error('Unreviewed file disclosure');
await p.screenshot({ path: join(out, 'python-tree-exact-review.png') });
await p.getByRole('button', { name: 'Decline model turn', exact: true }).click();
await p.getByRole('button', { name: 'Investigate request', exact: true }).waitFor();
fs.writeFileSync(
  join(out, 'python-tree-results.json'),
  JSON.stringify({
    treeAnalysis: true,
    filesAnalyzed: 3,
    routeCount: 4,
    prefixResolution: true,
    duplicateDetection: true,
    perFileAttribution: true,
    noImports: true,
    draftAdded: true,
    exactReviewedReport: true,
    declineBeforeModel: true,
  }),
);
await b.close();
