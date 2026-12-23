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
const base = {
  version: 1,
  name: 'Actual update project',
  selectedEnvironment: 'local',
  environments: [{ id: 'local', name: 'Local', values: [] }],
  requests: [],
};
let reads = 0;
await p.route('http://127.0.0.1:4319/command', async (route) => {
  const data = route.request().postDataJSON();
  if (data.command === 'list_projects')
    return route.fulfill({
      json: [
        { id: 'default', name: 'Default', description: '' },
        { id: 'actual', name: 'Actual update project', description: '' },
        { id: 'other', name: 'Other', description: '' },
      ],
    });
  if (data.command === 'load_workspace') {
    reads++;
    return route.fulfill({
      json: {
        sessionToken: 'fixture-session',
        workspace: base,
        projectId: 'actual',
        updateInProgress: true,
      },
    });
  }
  return route.fulfill({ json: null });
});
await p.goto('http://127.0.0.1:1420');
await p.getByRole('button', { name: 'Actual update project LOCAL PROJECT', exact: true }).waitFor();
await p.getByRole('button', { name: 'Actual update project LOCAL PROJECT', exact: true }).click();
await p.getByRole('button', { name: 'Other', exact: false }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Project mismatch'),
);
await p.getByRole('button', { name: 'Actual update project LOCAL PROJECT', exact: true }).waitFor();
if (reads < 2) throw Error('Missing mismatch check');
await p.screenshot({ path: join(output, 'update-project-blocked.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'update-project-results.json'),
  JSON.stringify({
    reloadActualIdentity: true,
    mismatchedUpdateProjectRejected: true,
    noMislabel: true,
  }),
);
await b.close();
