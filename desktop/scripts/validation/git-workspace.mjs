import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const out = process.env.INTEND_TEST_OUTPUT,
  repo = join(out, 'git-coll');
fs.mkdirSync(repo, { recursive: true });
fs.writeFileSync(join(repo, 'notes.txt'), 'keep-me');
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
await p.getByText('Not a Git repository yet.', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Initialize local repository', exact: true }).click();
await p.waitForFunction(() =>
  document
    .querySelector('.statusbar')
    ?.textContent.includes('Initialized an empty local Git repository'),
);
await p.getByText('Local repository on branch main.', { exact: true }).waitFor();
// Pre-stage unrelated user work BEFORE the collection commit.
fs.writeFileSync(join(repo, 'notes.txt'), 'user staged work');
execFileSync('git', ['-C', repo, 'add', '--', 'notes.txt']);
await p.getByLabel('Git author name').fill('Fixture Author');
await p.getByLabel('Git author email').fill('fixture@example.com');
await p.getByRole('button', { name: 'Review collection commit', exact: true }).click();
await p.getByRole('heading', { name: 'Review collection commit', exact: true }).waitFor();
await p
  .locator('.modal')
  .getByText(/Local commit only - no push, remote or cloud sync/)
  .waitFor();
await p.locator('.modal').getByText('New: workspace.json', { exact: true }).waitFor();
await p
  .locator('.modal')
  .getByText(/^New: requests\//)
  .first()
  .waitFor();
await p.getByLabel('Commit message').fill('Add collection baseline');
await p.screenshot({ path: join(out, 'git-workspace-review-dark.png') });
await p.getByRole('button', { name: 'Commit locally', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('Committed '),
);
// Independent git verification of what the app committed.
const log = execFileSync('git', ['-C', repo, 'log', '--format=%an|%ae|%s']).toString().trim();
if (log !== 'Fixture Author|fixture@example.com|Add collection baseline')
  throw Error('Commit identity wrong: ' + log);
const committed = execFileSync('git', ['-C', repo, 'ls-tree', '-r', '--name-only', 'HEAD'])
  .toString()
  .trim()
  .split('\n');
if (
  !committed.includes('workspace.json') ||
  !committed.includes('intend-directory.json') ||
  !committed.some((f) => f.startsWith('requests/') && f.endsWith('.json'))
)
  throw Error('Mirror files missing: ' + committed);
if (committed.includes('notes.txt'))
  throw Error('Pre-staged user file entered the collection commit');
const stillStaged = execFileSync('git', ['-C', repo, 'diff', '--cached', '--name-only']).toString();
if (!stillStaged.includes('notes.txt')) throw Error('Pre-staged user work lost from the index');
if (fs.readFileSync(join(repo, 'notes.txt'), 'utf8') !== 'user staged work')
  throw Error('Unrelated file modified');
for (const f of committed.filter((f) => f.endsWith('.json'))) {
  const content = execFileSync('git', ['-C', repo, 'show', 'HEAD:' + f]).toString();
  if (/BEGIN [A-Z ]*PRIVATE KEY/.test(content)) throw Error('Secret marker in ' + f);
}
const firstRequest = committed.find((f) => f.startsWith('requests/'));
const mirrored = JSON.parse(
  execFileSync('git', ['-C', repo, 'show', 'HEAD:' + firstRequest]).toString(),
);
if (mirrored.body !== '' || mirrored.notes !== '') throw Error('Mirror not redacted');
const marker = JSON.parse(
  execFileSync('git', ['-C', repo, 'show', 'HEAD:intend-directory.json']).toString(),
);
if (!Array.isArray(marker.files) || !marker.files.includes(firstRequest))
  throw Error('Ownership list missing from marker');
// History shows in product.
await p
  .getByText(/Add collection baseline/)
  .first()
  .waitFor();
// Externally modified mirror file blocks the next commit and is preserved.
fs.writeFileSync(join(repo, firstRequest), '{"hand":"edited"}');
await p.getByRole('button', { name: 'Review collection commit', exact: true }).click();
await p.getByRole('heading', { name: 'Review collection commit', exact: true }).waitFor();
await p
  .locator('.modal')
  .getByText(/was changed outside INTEND since the last collection commit/)
  .waitFor();
if (await p.getByRole('button', { name: 'Commit locally', exact: true }).isEnabled())
  throw Error('Commit must be disabled while collisions exist');
await p.screenshot({ path: join(out, 'git-workspace-collision-dark.png') });
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
if (fs.readFileSync(join(repo, firstRequest), 'utf8') !== '{"hand":"edited"}')
  throw Error('External edit was overwritten');
execFileSync('git', ['-C', repo, 'checkout', '--', '.']);
// Clean re-review reports no changes and refuses to commit.
await p.getByRole('button', { name: 'Review collection commit', exact: true }).click();
await p.getByRole('heading', { name: 'Review collection commit', exact: true }).waitFor();
await p.locator('.modal').getByText('No collection changes to commit.', { exact: true }).waitFor();
if (await p.getByRole('button', { name: 'Commit locally', exact: true }).isEnabled())
  throw Error('Commit must be disabled with no changes');
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
const count = execFileSync('git', ['-C', repo, 'rev-list', '--count', 'HEAD']).toString().trim();
if (count !== '1') throw Error('Unexpected extra commit: ' + count);
// Repo config was not written with author identity.
const cfg = fs.existsSync(join(repo, '.git', 'config'))
  ? fs.readFileSync(join(repo, '.git', 'config'), 'utf8')
  : '';
if (/user\s*=/i.test(cfg)) throw Error('Repo config gained a user identity');
// Second repo: pre-existing files at mirror paths block the commit; a pre-existing README is never touched.
const repo2 = join(out, 'git-coll-2');
fs.mkdirSync(repo2, { recursive: true });
fs.writeFileSync(join(repo2, 'workspace.json'), '{"user":"content"}');
fs.writeFileSync(join(repo2, 'README.md'), 'user readme');
fs.mkdirSync(join(repo2, 'requests'));
fs.writeFileSync(join(repo2, 'requests', 'keep.json'), '{"mine":true}');
await p.getByLabel('Collection Git folder').fill(repo2);
await p.getByRole('button', { name: 'Link folder for commits', exact: true }).click();
await p.getByText('Not a Git repository yet.', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Initialize local repository', exact: true }).click();
await p.getByText('Local repository on branch main.', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Review collection commit', exact: true }).click();
await p.getByRole('heading', { name: 'Review collection commit', exact: true }).waitFor();
await p
  .locator('.modal')
  .getByText(/workspace\.json - exists already and is not part of a previous collection commit/)
  .waitFor();
if (await p.getByRole('button', { name: 'Commit locally', exact: true }).isEnabled())
  throw Error('Commit must be disabled on pre-existing mirror path');
await p.getByRole('button', { name: 'Cancel', exact: true }).click();
if (fs.readFileSync(join(repo2, 'workspace.json'), 'utf8') !== '{"user":"content"}')
  throw Error('Pre-existing workspace.json overwritten');
fs.unlinkSync(join(repo2, 'workspace.json'));
await p.getByRole('button', { name: 'Review collection commit', exact: true }).click();
await p.getByRole('heading', { name: 'Review collection commit', exact: true }).waitFor();
await p.getByLabel('Commit message').fill('Baseline');
await p.getByRole('button', { name: 'Commit locally', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('Committed '),
);
if (fs.readFileSync(join(repo2, 'README.md'), 'utf8') !== 'user readme')
  throw Error('Pre-existing README overwritten');
if (fs.readFileSync(join(repo2, 'requests', 'keep.json'), 'utf8') !== '{"mine":true}')
  throw Error('User request file lost');
const committed2 = execFileSync('git', [
  '-C',
  repo2,
  'ls-tree',
  '-r',
  '--name-only',
  'HEAD',
]).toString();
if (committed2.includes('README.md') || committed2.includes('keep.json'))
  throw Error('User files committed in repo2');
await p.locator('.info-box').filter({ hasText: 'Local Git only' }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'git-workspace-linked-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.locator('.info-box').filter({ hasText: 'Local Git only' }).scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'git-workspace-linked-light.png') });
fs.writeFileSync(
  join(out, 'git-workspace-results.json'),
  JSON.stringify({
    linked: true,
    initialized: true,
    branch: 'main',
    commitVerified: true,
    authorScoped: true,
    mirrorRedacted: true,
    ownershipList: true,
    preStagedPreserved: true,
    externalEditBlocked: true,
    preExistingBlocked: true,
    readmeUntouched: true,
    userRequestFileSafe: true,
    noChangeRefused: true,
    changesListedInReview: true,
    historyVisible: true,
  }),
);
await b.close();
