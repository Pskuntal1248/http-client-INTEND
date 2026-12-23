import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  folder = join(out, 'mixed-project');
fs.mkdirSync(folder);
const source = {
  'api.py': '@app.get("/items")\ndef items(): return []\n',
  'Orders.java':
    'import org.springframework.web.bind.annotation.RestController;import org.springframework.web.bind.annotation.GetMapping;@RestController class Orders{@GetMapping("/orders") public String orders(){return "ok";}}',
  'large.py': '#'.repeat(66000),
};
for (const [n, s] of Object.entries(source)) fs.writeFileSync(join(folder, n), s);
const b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1560, height: 1100 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let models = 0,
  sends = 0;
p.on('request', (r) => {
  const body = r.postData() || '';
  if (r.url().endsWith('/command') && body.includes('"command":"start_request"')) sends++;
});
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
const initial = await p.getByLabel('Request URL').inputValue();
await p.getByRole('button', { name: 'Explorer', exact: true }).click();
await p.getByLabel('Local source folder').fill(folder);
await p.getByRole('button', { name: 'Open read-only folder', exact: true }).click();
await p.getByRole('button', { name: 'api.py', exact: true }).click();
await p.getByRole('button', { name: 'Prepare source snippet review', exact: true }).click();
await p.locator('.assistant-context-settings').evaluate((e) => (e.open = true));
await p
  .getByText('Source snippet, reviewed folder and local static analysis', { exact: true })
  .click();
await p.getByRole('button', { name: 'Analyze reviewed Java/Python folder', exact: true }).click();
await p.getByLabel('Exact Java/Python source selection', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Analyze exactly reviewed selection', exact: true }).click();
await p.locator('.source-tree-analysis pre').waitFor();
await p.getByRole('button', { name: 'Investigate reviewed project locally', exact: true }).click();
const inspect = p.getByLabel('Reviewed Python project investigation', { exact: true });
await inspect.waitFor();
const result = JSON.parse(await inspect.inputValue());
if (
  result.sourceEngine !== 'reviewed-java-python-static-source-v1' ||
  result.routes.length !== 2 ||
  result.selectionCoverage.omitted[0].reason !== 'file-over64KiB'
)
  throw Error('Mixed project provenance/coverage missing');
if (fs.existsSync(join(out, 'ai-request-wire.json')) || sends)
  throw Error('Local investigation disclosed or executed');
await p.getByLabel('Project draft base URL').fill('http://127.0.0.1:4320');
await inspect.evaluate((e) => (e.scrollTop = 0));
await p.locator('.project-investigation').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'python-project-local-dark.png') });
const java = result.routes.findIndex((r) => r.file === 'Orders.java');
await p
  .getByRole('button', { name: `Prepare route and test draft ${java + 1}`, exact: true })
  .click();
const draft = p.getByLabel('Source request draft', { exact: true });
await draft.waitFor();
await draft.scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'python-project-draft-dark.png') });
const d = JSON.parse(await draft.inputValue());
if (
  !d.url.endsWith('/orders') ||
  d.assertions[0].expected !== '200' ||
  !d.notes.includes('placeholder') ||
  !d.notes.includes('Orders.java')
)
  throw Error('Draft evidence lost');
await p.getByRole('button', { name: 'Add reviewed source draft to editor', exact: true }).click();
if (!(await p.getByLabel('Request URL').inputValue()).endsWith('/orders') || sends)
  throw Error('Explicit draft failed or sent');
await p.locator('.assistant-context-settings').evaluate((e) => (e.open = true));
await p.getByText('Model connection', { exact: false }).first().click();
await p.getByLabel('AI provider', { exact: true }).click();
await p.getByRole('option', { name: 'Local / custom compatible', exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model').fill('fixture-python-project');
await p.locator('.conversation-controls').evaluate((e) => (e.open = true));
await p.getByLabel('Use Python agent layer').check();
await p.getByLabel('Assistant task', { exact: true }).click();
await p
  .getByRole('option', { name: 'Investigate reviewed project (Python layer)', exact: true })
  .evaluate((e) => e.click());
await p.locator('.source-tree-analysis input[type=checkbox]').check();
await p
  .getByLabel('Ask assistant')
  .fill('Investigate the reviewed mixed project and explain missing test evidence.');
await p.locator('.consent input').check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
for (let t = 0; t < 2; t++) {
  await p.getByLabel('Approve exact model payload', { exact: true }).waitFor();
  if (t === 1) {
    await p.screenshot({ path: join(out, 'python-project-model-review-dark.png') });
    const text = await p.textContent('body');
    if (!text.includes('python-reviewed-project-investigation-v1'))
      throw Error('Tool result missing exact review');
  }
  await p.getByLabel('Approve exact model payload', { exact: true }).check();
  await p.getByRole('button', { name: 'Send this model turn', exact: true }).click();
  await p.waitForTimeout(500);
}
await p.locator('.session-conversation').evaluate((e) => (e.open = true));
await p.locator('pre', { hasText: 'Fixture Python project investigation ready' }).last().waitFor();
await p.getByLabel('Switch to light theme').click();
await p.locator('.project-investigation article').last().scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'python-project-local-light.png') });
const wire = JSON.parse(fs.readFileSync(join(out, 'ai-request-wire.json'), 'utf8'));
if (
  !JSON.stringify(wire).includes('python-reviewed-project-investigation-v1') ||
  !JSON.stringify(wire).includes('Orders.java')
)
  throw Error('Missing model tool evidence');
for (const [n, s] of Object.entries(source))
  if (fs.readFileSync(join(folder, n), 'utf8') !== s) throw Error('Source changed');
if (sends) throw Error('Unexpected API request');
fs.writeFileSync(
  join(out, 'python-project-results.json'),
  JSON.stringify({
    mixedJavaPython: true,
    sharedReport: true,
    coverageOmissions: true,
    localNoModel: true,
    explicitDraftApply: true,
    editablePlaceholderTests: true,
    twoExactModelTurns: true,
    noApiSend: true,
    sourceUnchanged: true,
    fixtureModelOnly: true,
  }),
);
await b.close();
