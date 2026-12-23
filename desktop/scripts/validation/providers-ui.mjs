import { chromium } from 'playwright-core';
import { join } from 'node:path';
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 1100 } });
let catalog = 0,
  inference = 0;
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.route('http://127.0.0.1:4319/command', async (r) => {
  const d = r.request().postDataJSON();
  if (d.command === 'list_ai_models') {
    catalog++;
    return r.fulfill({
      json: {
        models: ['fixture-model-a', 'fixture-model-b'],
        hasMore: false,
        message: 'Fixture catalog only. No real provider contacted.',
      },
    });
  }
  if (d.command === 'ask_agent') inference++;
  return r.continue();
});
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
await p.getByRole('tab', { name: 'Assistant', exact: true }).click();
await p.getByLabel('AI provider', { exact: true }).click();
await p.getByRole('option', { name: 'Anthropic', exact: true }).click();
if (catalog || inference) throw Error('Provider selection called remote');
await p.getByLabel('AI provider key').fill('fixture-only-not-real');
await p.getByRole('button', { name: 'Load models', exact: true }).click();
await p.waitForTimeout(200);
if (catalog !== 1 || inference) throw Error('Catalog triggered inference');
await p.getByLabel('Available AI models').click();
await p.getByRole('option', { name: 'fixture-model-b', exact: true }).click();
if ((await p.getByLabel('AI model', { exact: true }).inputValue()) !== 'fixture-model-b')
  throw Error('Model selection failed');
await p.getByLabel('AI provider', { exact: true }).click();
await p.getByRole('option', { name: 'Gemini', exact: true }).click();
if (
  (await p.getByLabel('AI provider key').inputValue()) ||
  (await p.getByLabel('AI model', { exact: true }).inputValue())
)
  throw Error('Provider change carried credentials/model');
await p.getByRole('button', { name: 'Load models', exact: true }).click();
await p.waitForTimeout(200);
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'provider-selector.png'),
  fullPage: true,
});
await b.close();
