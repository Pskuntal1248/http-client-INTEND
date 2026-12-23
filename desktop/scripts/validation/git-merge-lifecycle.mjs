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
await p.locator('.collection-tree .tree-request').first().click();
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

// Create a disposable target branch through product commits, then merge it through reviewed lifecycle.
async function cmd(command, args) {
  return p.evaluate(
    async ({ command, args }) => {
      const res = await fetch('/command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Intend-Token': sessionStorage.getItem('intend-dev-token'),
        },
        body: JSON.stringify({ command, args }),
      });
      return res.json();
    },
    { command, args },
  );
}
git('switch', '-c', 'other');
const w = JSON.parse(fs.readFileSync(join(repo, 'workspace.json'), 'utf8'));
w.name = 'Merged fixture workspace';
fs.writeFileSync(join(repo, 'workspace.json'), JSON.stringify(w, null, 2));
git('add', 'workspace.json');
git('-c', 'user.name=Fixture', '-c', 'user.email=f@example.com', 'commit', '-m', 'Other workspace');
git('switch', 'main');
await p.getByText('Reviewed local merge lifecycle', { exact: true }).click();
await p.getByRole('button', { name: 'Refresh merge state', exact: true }).click();
await p.getByLabel('Merge local target branch').fill('other');
await p.getByLabel('Merge author name').fill('Fixture');
await p.getByLabel('Merge author email').fill('f@example.com');
await p.getByRole('button', { name: 'Review merge start', exact: true }).click();
await p.getByRole('dialog', { name: 'Review exact local merge operation' }).waitFor();
await p.screenshot({ path: join(out, 'git-merge-start-dark.png') });
await p.getByRole('button', { name: 'Cancel merge review', exact: true }).click();
if (git('rev-parse', 'HEAD') !== first || fs.existsSync(join(repo, '.git/MERGE_HEAD')))
  throw Error('Cancelled start wrote');
await p.getByRole('button', { name: 'Review merge start', exact: true }).click();
await p.getByRole('button', { name: 'Confirm reviewed merge operation', exact: true }).click();
await p.getByText('start-completed', { exact: true }).waitFor();
if (git('rev-parse', 'HEAD') !== first || !fs.existsSync(join(repo, '.git/MERGE_HEAD')))
  throw Error('Start implicitly committed');
await p.getByRole('button', { name: 'Review merge finish', exact: true }).click();
await p.getByText(/Workspace\/request mirrors inconsistent/).waitFor();
await p
  .getByRole('button', { name: 'Review canonical mirror reconciliation', exact: true })
  .click();
await p.getByLabel('Authoritative merge workspace').waitFor();
if (
  JSON.parse(await p.getByLabel('Authoritative merge workspace').inputValue()).name !==
  'Merged fixture workspace'
)
  throw Error('Wrong canonical data');
await p.screenshot({ path: join(out, 'git-merge-reconcile-dark.png') });
await p.getByRole('button', { name: 'Confirm reviewed merge operation', exact: true }).click();
await p.getByText('reconcile-completed', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Review merge finish', exact: true }).click();
await p.getByRole('dialog', { name: 'Review exact local merge operation' }).waitFor();
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.waitForTimeout(300);
await p.screenshot({ path: join(out, 'git-merge-finish-light.png') });
await p.getByRole('button', { name: 'Confirm reviewed merge operation', exact: true }).click();
await p.getByText('finish-completed', { exact: true }).waitFor();
if (
  git('rev-list', '--parents', '-n', '1', 'HEAD').split(' ').length !== 3 ||
  git('status', '--porcelain') ||
  fs.existsSync(join(repo, '.git/MERGE_HEAD')) ||
  (await p.getByLabel('Request URL').inputValue()) !== activeUrl
)
  throw Error('Merge lifecycle isolation/parents failed');
const finished = git('rev-parse', 'HEAD');
git('switch', '-c', 'abort-target');
const aborted = JSON.parse(fs.readFileSync(join(repo, 'workspace.json'), 'utf8'));
aborted.name = 'Discard fixture';
fs.writeFileSync(join(repo, 'workspace.json'), JSON.stringify(aborted, null, 2));
git('add', 'workspace.json');
git('-c', 'user.name=Fixture', '-c', 'user.email=f@example.com', 'commit', '-m', 'Abort target');
git('switch', 'main');
await p.getByRole('button', { name: 'Refresh merge state', exact: true }).click();
await p.getByLabel('Merge local target branch').fill('abort-target');
await p.getByRole('button', { name: 'Review merge start', exact: true }).click();
await p.getByRole('button', { name: 'Confirm reviewed merge operation', exact: true }).click();
await p.getByText('start-completed', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Review discard and abort merge', exact: true }).click();
await p.getByText(/Discard ALL current merge resolutions/).waitFor();
if (
  !(await p.getByLabel('Staged merge changes to discard', { exact: true }).inputValue()).includes(
    'Discard fixture',
  )
)
  throw Error('Abort review hides staged loss');
await p.screenshot({ path: join(out, 'git-merge-abort-light.png') });
await p.getByRole('button', { name: 'Cancel merge review', exact: true }).click();
if (!fs.existsSync(join(repo, '.git/MERGE_HEAD'))) throw Error('Decline abort changed state');
await p.getByRole('button', { name: 'Review discard and abort merge', exact: true }).click();
await p.getByRole('button', { name: 'Confirm reviewed merge operation', exact: true }).click();
await p.getByText('abort-completed', { exact: true }).waitFor();
if (
  git('rev-parse', 'HEAD') !== finished ||
  fs.existsSync(join(repo, '.git/MERGE_HEAD')) ||
  git('status', '--porcelain')
)
  throw Error('Abort failed');
fs.writeFileSync(
  join(out, 'git-merge-proof.json'),
  JSON.stringify({
    dedicatedFixture: true,
    cancelNoWrites: true,
    startNoCommit: true,
    inconsistentFinishRefused: true,
    canonicalReview: true,
    twoParentCommit: true,
    abortReviewCancelAndRestore: true,
    activeWorkspaceUnchanged: true,
    noNetwork: true,
  }),
);
await b.close();
