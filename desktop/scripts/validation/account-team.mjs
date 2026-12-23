import { chromium } from 'playwright-core';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  base = 'http://127.0.0.1:4330';
async function api(path, args = {}, token, expect = 200) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(args),
  });
  const value = await r.json();
  if (r.status !== expect) throw Error(path + ':' + r.status + ':' + JSON.stringify(value));
  return value;
}
async function identity(user) {
  const attempt = await api('/begin', { provider: 'google' });
  const url = new URL(attempt.authorizationUrl);
  url.searchParams.set('fixture_user', user);
  await fetch(url);
  return api('/finish', attempt);
}
const editor = await identity('editor'),
  viewer = await identity('viewer'),
  outsider = await identity('outsider');
const b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1050 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.locator('.collection-tree .tree-request').first().click();
await p.getByLabel('Request URL').waitFor();
await p.getByRole('button', { name: 'Settings', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Settings categories' })
  .getByRole('button', { name: 'Account', exact: true })
  .click();
await p.getByRole('button', { name: 'Prepare GitHub sign-in', exact: true }).click();
await p.getByText('Inspect exact authorization URL', { exact: true }).click();
await fetch(await p.getByLabel('Sign-in authorization URL').inputValue());
await p.getByRole('button', { name: 'Check completed sign-in', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Account views' })
  .getByRole('button', { name: 'Teams', exact: true })
  .click();
await p.getByText('Create a private team', { exact: true }).click();
await p.getByLabel('New private team name').fill('Fixture private team');
await p.getByRole('button', { name: 'Create private team', exact: true }).click();
await p.getByText('Private team created on configured service.', { exact: false }).waitFor();
await p.locator('.account-page-heading').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'account-teams-overview-dark.png') });
await p.setViewportSize({ width: 1100, height: 820 });
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p.waitForTimeout(400);
await p.screenshot({ path: join(out, 'account-teams-overview-narrow-light.png') });
await p.setViewportSize({ width: 1440, height: 1050 });
await p.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
if ((await p.locator('.account-panel').innerText()).includes('remain disconnected'))
  throw Error('Stale connection status');
const panel = p.getByRole('region', { name: 'Private team snapshots' });
await p
  .getByRole('button', { name: 'Review current portable workspace for upload', exact: true })
  .click();
if (
  (await p
    .getByRole('button', { name: 'Publish exact reviewed snapshot', exact: true })
    .isEnabled()) ||
  (await p.getByLabel('Approve exact private team snapshot').isEnabled())
)
  throw Error('No exact review gate');
await p.locator('.team-exact-review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'account-team-readable-summary-dark.png') });
const snapshot = JSON.parse(
  await p.getByLabel('Exact private team snapshot', { exact: true }).inputValue(),
);
if (snapshot.requests.length !== 5 || snapshot.name !== 'INTEND Development')
  throw Error('Wrong local snapshot');
if (!(await p.getByLabel('Exact private team snapshot', { exact: true }).isVisible()))
  await p.getByText('Inspect exact private snapshot', { exact: true }).click();
await p.getByLabel('Approve exact private team snapshot').check();
await p.getByRole('button', { name: 'Publish exact reviewed snapshot', exact: true }).click();
await p.getByText('Exact reviewed snapshot published.', { exact: false }).waitFor();
await p.getByText('Manage invitations and members', { exact: true }).click();
await p.getByLabel('Invite account ID').fill(editor.userId);
await p.getByLabel('Invite role').selectOption('editor');
await p.getByRole('button', { name: 'Create reviewed account-ID invitation', exact: true }).click();
await p.waitForFunction((id) => {
  const e = document.querySelector('[aria-label="Private team details"]');
  try {
    return JSON.parse(e.value).userId === id;
  } catch {
    return false;
  }
}, editor.userId);
let invitation = JSON.parse(await p.getByLabel('Private team details').inputValue());
const teamId = invitation.teamId;
await api('/team/accept', invitation, outsider.sessionToken, 400);
await api('/team/accept', invitation, editor.sessionToken);
await api('/team/accept', invitation, editor.sessionToken, 400);
await api('/team/read', { teamId }, outsider.sessionToken, 400);
let read = await api('/team/read', { teamId }, editor.sessionToken);
if (read.role !== 'editor' || read.revision !== 1 || read.snapshot.requests.length !== 5)
  throw Error('Wrong editor snapshot');
await api('/team/publish', { teamId, expectedRevision: 1, snapshot }, editor.sessionToken);
await p
  .getByRole('button', { name: 'Review current portable workspace for upload', exact: true })
  .click();
if (!(await p.getByLabel('Exact private team snapshot', { exact: true }).isVisible()))
  await p.getByText('Inspect exact private snapshot', { exact: true }).click();
await p.getByLabel('Approve exact private team snapshot').check();
await p.getByRole('button', { name: 'Publish exact reviewed snapshot', exact: true }).click();
await p.getByText('Account service refused action.', { exact: false }).waitFor();
if ((await api('/team/read', { teamId }, editor.sessionToken)).revision !== 2)
  throw Error('Stale overwrite');
await p.getByRole('button', { name: 'Review latest private snapshot', exact: true }).click();
await p.getByText('Inspect exact private snapshot', { exact: true }).click();
await p.getByLabel('Exact private team snapshot', { exact: true }).waitFor();
if (!(await p.getByLabel('Exact private team snapshot', { exact: true }).isVisible()))
  await p.getByText('Inspect exact private snapshot', { exact: true }).click();
await p.getByLabel('Approve exact private team snapshot').check();
const download = p.waitForEvent('download');
await p.getByRole('button', { name: 'Download exact reviewed snapshot', exact: true }).click();
await (await download).saveAs(join(out, 'reviewed-team-snapshot.json'));
await p.getByText('Reviewed snapshot downloaded.', { exact: false }).waitFor();
await p.getByLabel('Invite account ID').fill(viewer.userId);
await p.getByLabel('Invite role').selectOption('viewer');
await p.getByRole('button', { name: 'Create reviewed account-ID invitation', exact: true }).click();
await p.waitForFunction((id) => {
  const e = document.querySelector('[aria-label="Private team details"]');
  try {
    return JSON.parse(e.value).userId === id;
  } catch {
    return false;
  }
}, viewer.userId);
invitation = JSON.parse(await p.getByLabel('Private team details').inputValue());
await api('/team/accept', invitation, viewer.sessionToken);
await api('/team/publish', { teamId, expectedRevision: 2, snapshot }, viewer.sessionToken, 400);
await api('/team/members', { teamId }, viewer.sessionToken, 400);
await api(
  '/team/changeRole',
  { teamId, userId: editor.userId, role: 'owner' },
  viewer.sessionToken,
  400,
);
await p.getByLabel('Invite account ID').fill(editor.userId);
await p.getByRole('button', { name: 'Remove exact member access', exact: true }).click();
await p.getByText('Member access removed.', { exact: true }).waitFor();
await api('/team/read', { teamId }, editor.sessionToken, 400);
await p.getByRole('button', { name: 'Read members and pending invitations', exact: true }).click();
await p.waitForFunction(() => {
  const e = document.querySelector('[aria-label="Private team details"]');
  try {
    return !!JSON.parse(e.value).members;
  } catch {
    return false;
  }
});
const members = JSON.parse(await p.getByLabel('Private team details').inputValue());
const owner = Object.keys(members.members).find((k) => members.members[k] === 'owner');
await p.getByLabel('Invite account ID').fill(owner);
await p.getByRole('button', { name: 'Remove exact member access', exact: true }).click();
await p.getByText('Account service refused action.', { exact: false }).waitFor();
await p.getByRole('button', { name: 'Read team audit', exact: true }).click();
await p.getByLabel('Private team details').waitFor();
await p.waitForFunction(() => {
  const e = document.querySelector('[aria-label="Private team details"]');
  try {
    return !!JSON.parse(e.value).audit;
  } catch {
    return false;
  }
});
if ((await p.getByLabel('Private team details').inputValue()).includes('requests'))
  throw Error('Snapshot leaked in audit');
await p.screenshot({ path: join(out, 'account-team-roles-dark.png'), fullPage: true });
await p.getByText('Manage invitations and members', { exact: true }).click();
await p.getByRole('button', { name: 'Review latest private snapshot', exact: true }).click();
await p.evaluate(() => (document.documentElement.dataset.theme = 'light'));
await p
  .getByRole('button', { name: 'Download exact reviewed snapshot', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'account-team-review-light.png') });
await p.getByRole('button', { name: 'Cancel snapshot review', exact: true }).click();
await p
  .getByRole('navigation', { name: 'Account views' })
  .getByRole('button', { name: 'Identity', exact: true })
  .click();
await p.getByRole('button', { name: 'Sign out', exact: true }).click();
await p.getByLabel('New private team name').waitFor({ state: 'detached' });
await p.keyboard.press('Escape');
if ((await p.getByLabel('Request URL').inputValue()) !== '{{BASE_URL}}/projects')
  throw Error('Local workspace replaced');
await b.close();
console.log(
  'PASS private team full HTTP+production UI:exact outgoing/incoming review,download not local replacement,three distinct authenticated identities,isolation,oneuse invitation,viewer refusal,editor CAS,stale publish refusal,member removal,last-owner protection,metadata-only audit,signout leaves local workspace',
);
