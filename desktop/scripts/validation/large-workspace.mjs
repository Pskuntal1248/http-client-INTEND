import { renameRequest } from './request-actions.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  data = join(output, 'data', 'workspace-v3.json'),
  w = JSON.parse(fs.readFileSync(data, 'utf8')),
  template = w.requests[0];
w.requests = Array.from({ length: 3500 }, (_, i) => ({
  ...template,
  id: 'large-' + i,
  name: 'Request ' + i,
  collection: 'Large API/Requests',
  url: 'http://127.0.0.1:4320/projects',
  assertions: [],
}));
fs.writeFileSync(data, JSON.stringify(w));
const b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const start = Date.now();
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
const loadMs = Date.now() - start;
if ((await p.locator('.tree-request').count()) > 201) throw Error('large DOM not bounded');
const typing = Date.now();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed');
const typeMs = Date.now() - typing;
await p.getByLabel('Search requests').fill('Request 3499');
await p.getByRole('button', { name: 'Request 3499', exact: false }).click();
await renameRequest(p, 'Last request updated');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(350);
const stored = JSON.parse(fs.readFileSync(data, 'utf8'));
if (stored.requests.length !== 3500 || stored.requests[3499].name !== 'Last request updated')
  throw Error('large save lost data');
fs.writeFileSync(
  join(output, 'large-results.json'),
  JSON.stringify(
    { requests: 3500, loadMs, typeMs, domBounded: true, searchLast: true, javaSavePreserved: true },
    null,
    2,
  ),
);
await p.screenshot({ path: join(output, 'large-workspace.png'), fullPage: true });
await b.close();
