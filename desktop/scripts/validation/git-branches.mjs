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
await p.getByLabel('New local branch').fill('feature/ui');
await p.getByRole('button', { name: 'Review branch creation', exact: true }).click();
await p.getByRole('heading', { name: 'Review local branch operation', exact: true }).waitFor();
await p.getByText(/without switching/).waitFor();
await p.screenshot({ path: join(out, 'git-branch-create-dark.png') });
await p.getByRole('button', { name: 'Confirm local branch operation', exact: true }).click();
await p
  .getByRole('heading', { name: 'Review local branch operation', exact: true })
  .waitFor({ state: 'hidden' });
if (git('branch', '--show-current') !== 'main' || git('rev-parse', 'feature/ui') !== first)
  throw Error('Create switched or wrong head');
await p.getByLabel('Switch local branch').selectOption('feature/ui');
await p.getByRole('button', { name: 'Review branch switch', exact: true }).click();
await p.getByRole('heading', { name: 'Review local branch operation', exact: true }).waitFor();
await p.getByText(/Active INTEND workspace and credentials stay unchanged/).waitFor();
await p.getByRole('button', { name: 'Confirm local branch operation', exact: true }).click();
await p
  .getByRole('heading', { name: 'Review local branch operation', exact: true })
  .waitFor({ state: 'hidden' });
await p.getByText('Local repository on branch feature/ui.', { exact: true }).waitFor();
if (
  git('branch', '--show-current') !== 'feature/ui' ||
  (await p.getByLabel('Request URL').inputValue()) !== activeUrl
)
  throw Error('Switch failed or changed active workspace');
fs.writeFileSync(join(repo, 'user.txt'), 'do not lose');
await p.getByLabel('Switch local branch').selectOption('main');
await p.getByRole('button', { name: 'Review branch switch', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent.includes('clean repository'),
);
if (
  git('branch', '--show-current') !== 'feature/ui' ||
  fs.readFileSync(join(repo, 'user.txt'), 'utf8') !== 'do not lose'
)
  throw Error('Dirty switch mutated data');
fs.unlinkSync(join(repo, 'user.txt'));
await p.getByRole('button', { name: 'Review branch switch', exact: true }).click();
await p.getByRole('heading', { name: 'Review local branch operation', exact: true }).waitFor();
await p.screenshot({ path: join(out, 'git-branch-switch-dark.png') });
await p.getByRole('button', { name: 'Cancel branch operation', exact: true }).click();
if (git('branch', '--show-current') !== 'feature/ui') throw Error('Cancel switched');
await p.getByLabel('Switch to light theme').click();
await p.getByRole('button', { name: 'Review branch switch', exact: true }).click();
await p.getByRole('heading', { name: 'Review local branch operation', exact: true }).waitFor();
await p.screenshot({ path: join(out, 'git-branch-switch-light.png') });
await p.getByRole('button', { name: 'Confirm local branch operation', exact: true }).click();
await p
  .getByRole('heading', { name: 'Review local branch operation', exact: true })
  .waitFor({ state: 'hidden' });
if (
  git('branch', '--show-current') !== 'main' ||
  (await p.getByLabel('Request URL').inputValue()) !== activeUrl
)
  throw Error('Return switch wrong');
fs.writeFileSync(
  join(out, 'git-branches-results.json'),
  JSON.stringify({
    createWithoutSwitch: true,
    switchReviewed: true,
    activeWorkspaceUnchanged: true,
    dirtyBlocked: true,
    cancelNoChange: true,
    returnMain: true,
  }),
);
await b.close();
