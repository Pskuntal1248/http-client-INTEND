import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  folder = join(out, 'java-source');
fs.mkdirSync(folder);
fs.writeFileSync(
  join(folder, 'Controller.java'),
  'import org.springframework.web.bind.annotation.RestController;\nimport org.springframework.web.bind.annotation.GetMapping;\n@RestController class Controller { static { if(true) throw new RuntimeException("never execute"); } @GetMapping("/projects") String projects(){return "PRIVATE_SOURCE_BODY_NOT_EXECUTED";} }',
);
fs.writeFileSync(join(folder, 'z.py'), '@app.get("/z")\ndef z(): return []\n');
fs.writeFileSync(join(folder, 'large.py'), '#'.repeat(66000));
const b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1600, height: 1500 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let actions = 0,
  networkStarts = 0,
  completed = false;
p.on('response', async (r) => {
  if (r.url().endsWith('/command')) {
    if (!r.ok()) console.log('COMMAND ERROR', await r.text());
    else if (r.request().postDataJSON().command === 'poll_run') {
      const run = await r.json();
      if (
        run.state === 'complete' &&
        run.status === 200 &&
        run.tests.length === 1 &&
        run.tests[0].passed
      )
        completed = true;
    }
  }
});
p.on('request', (r) => {
  if (
    r.url().endsWith('/command') &&
    ['start_request', 'ask_agent'].includes(r.postDataJSON().command)
  )
    networkStarts++;
  if (r.url().endsWith('/command') && r.postData()?.includes('"command":"analyze_source_tree"'))
    actions++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Explorer', exact: true }).click();
await p.getByLabel('Local source folder').fill(folder);
await p.getByRole('button', { name: 'Open read-only folder', exact: true }).click();
await p.getByRole('button', { name: 'Controller.java', exact: true }).click();
await p.getByRole('button', { name: 'Prepare source snippet review', exact: true }).click();
await p.locator('.assistant-context-settings').evaluate((e) => (e.open = true));
await p
  .getByText('Source snippet, reviewed folder and local static analysis', { exact: true })
  .click();
await p.getByRole('button', { name: 'Analyze reviewed Java/Python folder', exact: true }).click();
await p.getByLabel('Exact Java/Python source selection', { exact: true }).waitFor();
const selected = JSON.parse(
  await p.getByLabel('Exact Java/Python source selection', { exact: true }).inputValue(),
);
if (
  selected.selected[0].name !== 'Controller.java' ||
  selected.selected[1].name !== 'z.py' ||
  selected.omitted[0].name !== 'large.py' ||
  selected.omitted[0].reason !== 'file-over64KiB'
)
  throw Error('Wrong exact selection');
await p
  .getByLabel('Exact Java/Python source selection', { exact: true })
  .evaluate((e) => (e.scrollTop = 0));
await p.screenshot({ path: join(out, 'java-source-review-dark.png') });
await p.getByRole('button', { name: 'Analyze exactly reviewed selection', exact: true }).click();
const report = p.locator('.source-tree-analysis pre');
await report.waitFor();
const parsed = JSON.parse(await report.innerText());
if (
  parsed.javaFilesAnalyzed !== 1 ||
  !parsed.routes.some(
    (r) => r.path === '/projects' && r.file === 'Controller.java' && r.line > 0,
  ) ||
  parsed.filesAnalyzed !== 2 ||
  parsed.selectionCoverage.omitted[0].reason !== 'file-over64KiB'
)
  throw Error('Selection coverage mismatch');
await p.locator('.agent-panel').evaluate((e) => e.style.setProperty('--assistant-width', '650px'));
await p.locator('.source-tree-analysis pre').evaluate((e) => {
  e.style.maxHeight = '420px';
  e.scrollTop = 180;
});
await p.locator('.source-coverage-summary').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'java-source-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
await p.screenshot({ path: join(out, 'java-source-light.png') });
await p.getByLabel('Folder draft base URL').fill('http://127.0.0.1:4320');
await p.getByRole('button', { name: 'Prepare GET /projects request draft', exact: true }).click();
await p.getByLabel('Source request draft').waitFor();
await p.getByLabel('Source request draft', { exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'java-source-review-light.png') });
await p.getByRole('button', { name: 'Add reviewed source draft to editor', exact: true }).click();
if ((await p.getByLabel('Request URL').inputValue()) !== 'http://127.0.0.1:4320/projects')
  throw Error('Draft not applied');
if (networkStarts !== 0) throw Error('Source work secretly sent traffic');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(600);
await p.waitForTimeout(800);
if (!completed) throw Error('Reviewed request/test did not complete successfully');
if (networkStarts !== 1) throw Error('Explicit source request not started');
fs.writeFileSync(
  join(out, 'java-source-results.json'),
  JSON.stringify({
    deterministicReviewedSelection: true,
    oversizedSkipped: true,
    exactCoverage: true,
    localOnly: true,
  }),
);
await b.close();
