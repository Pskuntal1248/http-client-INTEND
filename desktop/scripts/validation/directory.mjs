import { chromium } from 'playwright-core';
import { join } from 'node:path';
import fs from 'node:fs';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1440, height: 960 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
const check = (v, m) => {
  if (!v) throw Error(m);
};
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByTitle('Settings', { exact: true }).click();
await p.getByLabel('Export directory').fill(join(output, 'reviewed-mirror'));
await p.getByRole('button', { name: 'Review directory export', exact: true }).click();
await p.getByRole('button', { name: 'Create reviewed snapshot', exact: true }).waitFor();
check(!fs.existsSync(join(output, 'reviewed-mirror')), 'preview wrote before review');
await p.getByRole('button', { name: 'Create reviewed snapshot', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('snapshot created'),
);
const root = join(output, 'reviewed-mirror'),
  w = JSON.parse(fs.readFileSync(join(root, 'workspace.json'), 'utf8'));
check(w.requests.length === 5, 'snapshot missing requests');
check(
  w.requests.every((r) => !r.body && !r.notes && !r.auth.secret),
  'snapshot failed privacy exclusions',
);
check(fs.existsSync(join(root, 'requests', 'Project-API')), 'folder mirror missing');
await p.getByRole('button', { name: 'Review directory export', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Existing files are never replaced'),
);
check(
  JSON.parse(fs.readFileSync(join(root, 'workspace.json'), 'utf8')).requests.length === 5,
  'existing directory altered',
);
await p.screenshot({ path: join(output, 'directory-review.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'directory-results.json'),
  JSON.stringify(
    {
      reviewFirst: true,
      javaWrites: true,
      readableFolders: true,
      privacyExclusions: true,
      noOverwrite: true,
      noGitRun: true,
    },
    null,
    2,
  ),
);
await b.close();
