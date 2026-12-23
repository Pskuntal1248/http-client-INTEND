import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
let starts = 0;
p.on('request', (r) => {
  if (r.url().endsWith('/command') && r.postDataJSON().command === 'start_request') starts++;
});
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const doc = {
  type: 'collection.insomnia.rest/5.0',
  name: 'Env migration',
  environments: {
    name: 'Base',
    data: { BASE: 'http://127.0.0.1:4320', count: 1, LABEL: 'fixture-private' },
    subEnvironments: [{ name: 'Stage', data: { count: 2 }, confidentialKeys: ['LABEL'] }],
  },
  collection: [
    {
      name: 'Environment request',
      method: 'GET',
      url: '{{ _.BASE }}/insomnia-env-check',
      headers: [
        { name: 'X-Count', value: '{{ _.count }}' },
        { name: 'X-Label', value: '{{ _.LABEL }}' },
      ],
    },
  ],
};
await p
  .locator('input[type=file]:not([webkitdirectory])')
  .first()
  .setInputFiles({
    name: 'insomnia.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  });
await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
const field = p.getByLabel('Review JSON'),
  w = JSON.parse(await field.inputValue()),
  stage = w.environments.find((e) => e.name === 'Base / Stage');
if (!stage || w.requests[0].url !== '{{BASE}}/insomnia-env-check') throw Error('migration');
if (
  !stage.values.find((v) => v.key === 'LABEL')?.secret ||
  w.environments[0].values.find((v) => v.key === 'LABEL')?.secret
)
  throw Error('Inherited confidentiality incorrect');
w.environments = [stage];
w.selectedEnvironment = stage.id;
w.requests[0].environmentId = stage.id;
await field.fill(JSON.stringify(w, null, 2));
await field.evaluate((el) => {
  const text = el.value.slice(0, el.value.lastIndexOf('LABEL'));
  el.scrollTop = Math.max(
    0,
    (text.split('\n').length - 2) * parseFloat(getComputedStyle(el).lineHeight) + 150,
  );
});
await p.screenshot({ path: join(out, 'insomnia-confidential-review-dark.png') });
if (starts) throw Error('autosend');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1200);
if ((await p.getByLabel('Request URL').inputValue()) !== '{{BASE}}/insomnia-env-check')
  throw Error('wrongrequest');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p
  .locator('.response-view')
  .getByText('true', { exact: false })
  .waitFor({ timeout: 5000 })
  .catch(async (e) => {
    console.log(await p.locator('body').innerText());
    throw e;
  });
await p.screenshot({ path: join(out, 'insomnia-environment-result.png') });
await p.keyboard.press('Control+s');
await p.waitForTimeout(350);
const saved = fs.readFileSync(join(out, 'data', 'workspace-v3.json'), 'utf8');
if (saved.includes('fixture-private')) throw Error('secretpersisted');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Environment request', exact: false }).first().click();
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.getByText('Enter session secret for environment variable LABEL', { exact: true }).waitFor();
await p.screenshot({ path: join(out, 'insomnia-confidential-reentry-light.png') });
if (starts !== 2) throw Error('unexpectedtraffic');
fs.writeFileSync(
  join(out, 'insomnia-env-proof.json'),
  JSON.stringify(
    {
      baseSubFlattening: true,
      plainReferencesConverted: true,
      selectedStageReviewed: true,
      explicitSendAttempts: starts,
      successfulWireCalls: 1,
      reloadRequiresSecretReentry: true,
      subOverrideOnWire: true,
      secretExcludedFromSave: true,
      reload: true,
    },
    null,
    2,
  ),
);
await b.close();
