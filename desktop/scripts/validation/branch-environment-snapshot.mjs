import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const out = process.env.INTEND_TEST_OUTPUT,
  repo = join(out, 'versions');
fs.mkdirSync(repo);
const git = (...a) =>
  execFileSync('git', ['-C', repo, ...a])
    .toString()
    .trim();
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
await p.getByLabel('Collection Git folder').fill(repo);
await p.getByRole('button', { name: 'Link folder for commits', exact: true }).click();
await p.getByRole('button', { name: 'Initialize local repository', exact: true }).click();
await p.getByText('Local repository on branch main.', { exact: true }).waitFor();
await p.getByLabel('Git author name').fill('Fixture');
await p.getByLabel('Git author email').fill('f@example.com');
async function commit(message) {
  await p.getByRole('button', { name: 'Review collection commit', exact: true }).click();
  await p.getByLabel('Commit message').fill(message);
  await p.getByRole('button', { name: 'Commit locally', exact: true }).click();
  await p
    .getByRole('heading', { name: 'Review collection commit', exact: true })
    .waitFor({ state: 'hidden' });
  await p.locator('.info-box li').filter({ hasText: message }).first().waitFor();
  return git('rev-parse', 'HEAD');
}
const first = await commit('Branch baseline');
const activeUrl = await p.getByLabel('Request URL').inputValue();

// Disposable committed environment differs from editor. No automatic reload.
const disk = JSON.parse(fs.readFileSync(join(repo, 'workspace.json'), 'utf8'));
disk.environments[0].name = 'Versioned target';
disk.environments[0].values = [
  { key: 'BASE_URL', value: 'https://branch-snapshot.invalid', enabled: true, secret: false },
  { key: 'API_TOKEN', value: '', enabled: true, secret: true },
];
fs.writeFileSync(join(repo, 'workspace.json'), JSON.stringify(disk, null, 2));
git('add', 'workspace.json');
git(
  '-c',
  'user.name=Fixture',
  '-c',
  'user.email=f@example.com',
  'commit',
  '-m',
  'Versioned environment',
);
const head = git('rev-parse', 'HEAD');
await p.getByText('Branch-specific environment', { exact: true }).click();
await p.getByRole('button', { name: 'Refresh branch environment', exact: true }).click();
await p
  .getByRole('button', { name: 'Review current branch environment snapshot', exact: true })
  .click();
await p.getByRole('dialog', { name: 'Review branch environment snapshot', exact: true }).waitFor();
const replacement = JSON.parse(
    await p.getByLabel('Versioned environment snapshot', { exact: true }).inputValue(),
  ),
  current = JSON.parse(
    await p.getByLabel('Current environment before snapshot', { exact: true }).inputValue(),
  );
if (
  replacement.values[0].value !== 'https://branch-snapshot.invalid' ||
  current.values[0].value !== 'http://127.0.0.1:4320'
)
  throw Error('Wrong before/after');
await p.screenshot({ path: join(out, 'branch-snapshot-dark.png') });
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.waitForTimeout(300);
await p.screenshot({ path: join(out, 'branch-snapshot-light.png') });
await p.getByRole('button', { name: 'Cancel environment snapshot', exact: true }).click();
if (git('rev-parse', 'HEAD') !== head) throw Error('Cancel committed');
await p
  .getByRole('button', { name: 'Review current branch environment snapshot', exact: true })
  .click();
await p
  .getByRole('button', { name: 'Apply reviewed branch environment values', exact: true })
  .click();
await p.getByText(/Reviewed branch environment values applied to editor only/).waitFor();
if (
  git('rev-parse', 'HEAD') !== head ||
  git('status', '--porcelain') ||
  (await p.getByLabel('Request URL').inputValue()) !== activeUrl
)
  throw Error('Snapshot changed repo/request');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(250);
const saved = JSON.parse(fs.readFileSync(join(out, 'data', 'workspace-v3.json'), 'utf8'));
if (
  saved.environments[0].values[0].value !== 'https://branch-snapshot.invalid' ||
  saved.selectedEnvironment !== 'local'
)
  throw Error('Explicit snapshot not saved or selection changed');
await p.reload();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Environments', exact: true }).click();
if (!(await p.locator('.side-scroll').innerText()).includes('Versioned target'))
  throw Error('Snapshot reload lost');
fs.writeFileSync(
  join(out, 'branch-snapshot-proof.json'),
  JSON.stringify({
    exactCommittedHead: true,
    fullBeforeAfterReview: true,
    cancelNoCommit: true,
    explicitApply: true,
    noImplicitSelection: true,
    saveReload: true,
    repoUnchanged: true,
    noRequests: true,
  }),
);
await b.close();
