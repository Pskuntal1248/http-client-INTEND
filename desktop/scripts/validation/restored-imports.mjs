import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT;
const b = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  headless: true,
  args: ['--no-sandbox'],
});
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
let starts = 0;
p.on('request', (r) => {
  if (r.postData()?.includes('start_request')) starts++;
});
const upload = async (name, doc) => {
  await p
    .locator('input[type=file]:not([webkitdirectory])')
    .first()
    .setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(doc)),
    });
  await p.getByRole('heading', { name: 'Review import', exact: true }).waitFor();
};
await upload('stage.json', {
  _postman_variable_scope: 'environment',
  name: 'Restored stage',
  values: [
    { key: 'FLAG', value: true },
    { key: 'OFF', value: 4, enabled: false },
    { key: 'TOKEN', value: 'fixture-private' },
  ],
});
await p.screenshot({ path: join(out, 'restored-environment-review.png') });
if (starts) throw Error('Implicit send');
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.keyboard.press('Control+s');
await p.waitForTimeout(300);
const saved = JSON.parse(fs.readFileSync(join(out, 'data', 'workspace-v3.json')));
const env = saved.environments.find((e) => e.name === 'Restored stage');
if (!env || env.values[1].enabled || env.values[2].value)
  throw Error('Environment persistence/privacy mismatch');
await p.reload();
await p.getByLabel('Request URL').waitFor();
const spec = {
  openapi: '3.0.3',
  info: { title: 'Restored refs' },
  servers: [{ url: 'http://127.0.0.1:4320' }],
  paths: { '/projects': { $ref: '#/components/pathItems/Read' } },
  components: {
    pathItems: {
      Read: {
        get: {
          summary: 'Restored reference request',
          parameters: [{ $ref: '#/components/parameters/Limit' }],
        },
      },
    },
    parameters: {
      Limit: { name: 'limit', in: 'query', schema: { $ref: '#/components/schemas/N' } },
    },
    schemas: { N: { default: '東京' } },
  },
};
await upload('refs.json', spec);
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
await p.getByLabel('Request URL').waitFor();
if (starts) throw Error('Implicit send');
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(500);
if (starts !== 1) throw Error('Expected exactly one explicit send');
await p.screenshot({ path: join(out, 'restored-reference-request.png') });
fs.writeFileSync(
  join(out, 'restored-imports-results.json'),
  JSON.stringify({
    environmentSaved: true,
    secretExcluded: true,
    reload: true,
    noImplicitSends: true,
    explicitSends: starts,
  }),
);
await b.close();
