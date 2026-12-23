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

// Manufacture a real disposable local merge conflict, never a user repository.
const base = JSON.parse(fs.readFileSync(join(repo, 'workspace.json'), 'utf8'));
function localCommit(name) {
  const w = structuredClone(base);
  w.name = name;
  if (name.startsWith('Ours')) w.requests[0].name = 'Independent ours request';
  else w.requests[0].url = 'https://theirs.example.test/independent';
  fs.writeFileSync(join(repo, 'workspace.json'), JSON.stringify(w, null, 2));
  git('add', 'workspace.json');
  git('-c', 'user.name=Fixture', '-c', 'user.email=f@example.com', 'commit', '-m', name);
  return w;
}
git('switch', '-c', 'other');
localCommit('Theirs build');
git('switch', 'main');
const ours = localCommit('Ours build');
const head = git('rev-parse', 'HEAD');
await p.getByText('Reviewed local merge lifecycle', { exact: true }).click();
await p.getByRole('button', { name: 'Refresh merge state', exact: true }).click();
await p.getByLabel('Merge local target branch').fill('other');
await p.getByLabel('Merge author name').fill('Fixture');
await p.getByLabel('Merge author email').fill('f@example.com');
await p.getByRole('button', { name: 'Review merge start', exact: true }).click();
await p.getByRole('button', { name: 'Confirm reviewed merge operation', exact: true }).click();
await p.getByText('merge-stopped-inspect-conflicts', { exact: true }).waitFor();
if (!git('ls-files', '--unmerged').includes('workspace.json'))
  throw Error('Expected managed conflict');
await p.getByText('Resolve local mirror conflicts', { exact: true }).click();
await p.getByRole('button', { name: 'Inspect unmerged files', exact: true }).click();
await p.getByLabel('Unmerged collection path').selectOption('workspace.json');
await p.getByLabel('Resolution JSON').waitFor();
if (!(await p.getByLabel('Resolution JSON').inputValue()).includes('<<<<<<<'))
  throw Error('Not real conflict');
await p.getByRole('button', { name: 'Build semantic merge draft', exact: true }).click();
await p.getByLabel('Semantic merge draft', { exact: true }).waitFor();
if (
  !(await p.getByRole('button', { name: 'Use resolved semantic draft', exact: true }).isDisabled())
)
  throw Error('Unresolved draft applicable');
if (git('rev-parse', 'HEAD') !== head || !git('ls-files', '--unmerged').includes('workspace.json'))
  throw Error('Draft secretly mutated Git');
await p.getByText('/name: Overlapping value edits', { exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'semantic-conflict-dark.png') });
await p.getByRole('button', { name: 'Choose ours at /name', exact: true }).click();
await p
  .getByRole('group', { name: 'Semantic merge draft', exact: true })
  .count()
  .catch(() => 0);
const combined = JSON.parse(
  await p.getByLabel('Combined JSON draft', { exact: true }).inputValue(),
);
if (
  combined.name !== ours.name ||
  combined.requests[0].name !== 'Independent ours request' ||
  combined.requests[0].url !== 'https://theirs.example.test/independent'
)
  throw Error('Independent changes not merged');
await p.getByLabel('Combined JSON draft', { exact: true }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'semantic-merge-dark.png') });
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.waitForTimeout(350);
await p.screenshot({ path: join(out, 'semantic-merge-light.png') });
await p.getByRole('button', { name: 'Use resolved semantic draft', exact: true }).click();
const draft = await p.getByLabel('Resolution JSON').inputValue();
if (JSON.parse(draft).name !== ours.name) throw Error('Wrong semantic draft');
await p.getByRole('button', { name: 'Review resolution', exact: true }).click();
await p.getByRole('group', { name: 'Review conflict resolution', exact: true }).waitFor();
await p.screenshot({ path: join(out, 'semantic-resolution-review-dark.png') });
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.waitForTimeout(350);
await p.screenshot({ path: join(out, 'semantic-resolution-review-light.png') });
await p.getByRole('button', { name: 'Cancel resolution review', exact: true }).click();
if (!git('ls-files', '--unmerged').includes('workspace.json')) throw Error('Cancel resolved');
await p.getByRole('button', { name: 'Review resolution', exact: true }).click();
await p.getByRole('button', { name: 'Replace and stage reviewed resolution', exact: true }).click();
await p.getByText(/Staged reviewed resolution for workspace.json/).waitFor();
if (
  git('ls-files', '--unmerged') ||
  git('rev-parse', 'HEAD') !== head ||
  fs.readFileSync(join(repo, 'workspace.json'), 'utf8') !== draft ||
  !fs.existsSync(join(repo, '.git', 'MERGE_HEAD')) ||
  (await p.getByLabel('Request URL').inputValue()) !== activeUrl
)
  throw Error('Resolution isolation failed');
await p.getByRole('button', { name: 'Refresh merge state', exact: true }).click();
await p
  .getByRole('button', { name: 'Review canonical mirror reconciliation', exact: true })
  .click();
await p.getByLabel('Authoritative merge workspace').waitFor();
await p.getByRole('button', { name: 'Confirm reviewed merge operation', exact: true }).click();
await p.getByText('reconcile-completed', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Review merge finish', exact: true }).click();
await p.getByLabel('Exact staged merge diff').waitFor();
if (
  !(await p.getByLabel('Exact staged merge diff').inputValue()).includes(
    'https://theirs.example.test/independent',
  )
)
  throw Error('Combined request not in canonical staged diff');
await p.getByRole('button', { name: 'Confirm reviewed merge operation', exact: true }).click();
await p.getByText('finish-completed', { exact: true }).waitFor();
if (
  git('rev-list', '--parents', '-n', '1', 'HEAD').split(' ').length !== 3 ||
  git('status', '--porcelain') ||
  fs.existsSync(join(repo, '.git/MERGE_HEAD')) ||
  (await p.getByLabel('Request URL').inputValue()) !== activeUrl
)
  throw Error('Semantic managed lifecycle failed');
const final = JSON.parse(fs.readFileSync(join(repo, 'workspace.json'), 'utf8'));
if (
  final.requests[0].name !== 'Independent ours request' ||
  final.requests[0].url !== 'https://theirs.example.test/independent'
)
  throw Error('Combined final lost edit');
fs.writeFileSync(
  join(out, 'semantic-managed-proof.json'),
  JSON.stringify({
    managedConflict: true,
    independentFieldsMerged: true,
    explicitOverlappingChoice: true,
    separateStage: true,
    separateCanonicalReview: true,
    separateFinish: true,
    twoParents: true,
    cleanTree: true,
    activeWorkspaceUnchanged: true,
  }),
);
await b.close();
