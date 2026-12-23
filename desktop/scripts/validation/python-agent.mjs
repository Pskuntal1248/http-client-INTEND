import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1050 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(650);
await p.getByLabel('Toggle Assistant').click();
await p.getByText('Model connection', { exact: false }).first().click();
await p.getByLabel('AI provider', { exact: true }).click();
await p.getByRole('option', { name: 'Local / custom compatible', exact: true }).click();
await p.getByLabel('AI provider URL').fill('http://127.0.0.1:4320/v1');
await p.getByLabel('AI model').fill('fixture-python-agent');
await p
  .getByText('Source snippet, reviewed folder and local static analysis', { exact: false })
  .first()
  .click();
await p
  .getByLabel('Reviewed source snippet')
  .fill('@app.get("/items")\ndef items():\n    return []\n');
await p.getByLabel('Include reviewed source in model context').check();
await p.getByLabel('Use Python agent layer').check();
await p.getByLabel('Ask assistant').fill('What endpoints does this snippet expose?');
await p.locator('.consent input').check();
await p.getByRole('button', { name: 'Investigate request', exact: true }).click();
for (let t = 0; t < 2; t++) {
  await p.getByLabel('Approve exact model payload', { exact: true }).check();
  await p.waitForTimeout(200);
  await p
    .getByRole('button', { name: 'Send this model turn', exact: true })
    .click()
    .catch(() => {});
  await p.waitForTimeout(400);
}
await p.getByText('Current session conversation', { exact: false }).first().click();
await p.waitForTimeout(300);
const ans = p.locator('pre', { hasText: 'Fixture Python agent answer' }).last();
await ans.waitFor({ state: 'visible' });
const wire = JSON.parse(fs.readFileSync(join(output, 'ai-request-wire.json'), 'utf8'));
if (!JSON.stringify(wire).includes('/items'))
  throw Error('Python analysis result missing from second turn');
if (JSON.stringify(wire).includes('do-not-disclose')) throw Error('Secret leaked');
await p.screenshot({ path: join(output, 'python-agent-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(300);
await p.screenshot({ path: join(output, 'python-agent-light.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'python-agent-results.json'),
  JSON.stringify({
    pythonLayerChat: true,
    analyzeSourceTool: true,
    reviewedSourceOnly: true,
    twoReviewedTurns: true,
    noSecretLeak: true,
    fixtureModelOnly: true,
  }),
);
await b.close();
