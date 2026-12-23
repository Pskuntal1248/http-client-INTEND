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
const first = await commit('Baseline version');
await p.getByLabel('Request URL').fill('http://127.0.0.1:4320/changed');
const second = await commit('Changed endpoint');
fs.writeFileSync(join(repo, 'notes.txt'), 'PRIVATE UNRELATED');
fs.writeFileSync(join(repo, 'workspace.json'), 'PRIVATE WORKING EDIT');
await p.getByLabel('Earlier collection version').selectOption(first);
await p.getByLabel('Later collection version').selectOption(second);
await p.getByRole('button', { name: 'Compare collection versions', exact: true }).click();
await p.getByRole('heading', { name: 'Collection version comparison', exact: true }).waitFor();
const diff = await p.getByLabel('Collection version diff').innerText();
if (
  !diff.includes('http://127.0.0.1:4320/changed') ||
  !diff.includes('requests/') ||
  diff.includes('PRIVATE') ||
  diff.includes('notes.txt')
)
  throw Error('Wrong diff ' + diff);
if (
  git('rev-parse', 'HEAD') !== second ||
  fs.readFileSync(join(repo, 'workspace.json'), 'utf8') !== 'PRIVATE WORKING EDIT'
)
  throw Error('Comparison mutated repository');
await p.screenshot({ path: join(out, 'git-versions-dark.png') });
await p.getByRole('button', { name: 'Close comparison', exact: true }).click();
await p.getByLabel('Switch to light theme').click();
await p.getByRole('button', { name: 'Compare collection versions', exact: true }).click();
await p.getByRole('heading', { name: 'Collection version comparison', exact: true }).waitFor();
await p.screenshot({ path: join(out, 'git-versions-light.png') });
fs.writeFileSync(
  join(out, 'git-versions-results.json'),
  JSON.stringify({
    twoUiCommits: true,
    exactCommittedDiff: true,
    workingEditsExcluded: true,
    unrelatedExcluded: true,
    noWrites: true,
  }),
);
await b.close();
