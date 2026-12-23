import { renameRequest } from './request-actions.mjs';
// Run from desktop: node scripts/validation/onboarding.mjs
// All gateway commands and non-Vite traffic are intercepted; no native/backend data is used.
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';

const APP = 'http://localhost:1420';
const GATEWAY = 'http://localhost:4319/command';
const STORAGE = 'intend-onboarding';
const COMPLETED = { version: 1, completed: true };
const AUTH_URL =
  'https://accounts.onboarding.invalid/authorize?provider=google&scope=openid+profile&code_challenge=fixture-only&code_challenge_method=S256&state=fixture-only';
const check = expect.configure({ timeout: 5000 });
const deadline = setTimeout(() => {
  console.error('FAIL onboarding: exceeded 120s overall deadline');
  process.exit(1);
}, 120_000);
deadline.unref();

function request(id = 'existing', name = 'Existing unsent request') {
  return {
    id,
    name,
    collection: 'Existing collection',
    protocol: 'http',
    method: 'GET',
    url: 'https://existing.onboarding.invalid/items',
    headers: [],
    params: [],
    body: '',
    variables: '{}',
    auth: { kind: 'none', username: '', secret: '' },
    assertions: [],
    captures: [],
    notes: 'Synthetic fixture; never sent.',
  };
}
function workspace(name = 'Existing workspace', requests = [request()]) {
  return {
    version: 1,
    name,
    requests,
    environments: [{ id: 'local', name: 'Local', values: [] }],
    selectedEnvironment: 'local',
  };
}
const welcome = (page) => page.getByRole('dialog', { name: 'Welcome to INTEND', exact: true });
const tasks = (page) =>
  page.getByRole('dialog', { name: 'Make your first API request', exact: true });
const onboarding = (page) => page.locator('.onboarding-dialog');
const button = (root, name) => root.getByRole('button', { name, exact: true });
async function completion(page, expected = COMPLETED) {
  assert.deepEqual(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORAGE),
    expected,
  );
}
async function localTasks(page) {
  await button(welcome(page), 'Continue without an account').click();
  await check(tasks(page)).toBeVisible();
  for (const title of [
    'Try a sample request',
    'Create a request',
    'Import a collection',
    'Explore a sample project',
  ]) {
    await check(tasks(page).getByRole('button', { name: new RegExp(title) })).toBeVisible();
  }
}
async function replay(page) {
  await button(page, 'Getting started').click();
  await check(welcome(page)).toBeVisible();
}
async function createDraft(page) {
  const modal = page.getByRole('dialog', { name: 'Create request', exact: true });
  await check(modal).toBeVisible();
  await check(modal.getByRole('button', { name: /^HTTP Requests and responses$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await button(modal, 'Create request').click();
  await check(modal).toHaveCount(0);
  await check(page.locator('.request-heading .request-title')).toHaveText('Untitled request');
  await check(page.getByLabel('Request URL', { exact: true })).toBeVisible();
}

async function fixture(browser, { configured = false, holdLoad = false } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(10000);
  const issues = [],
    calls = [],
    permits = new Map();
  const original = workspace();
  const stored = new Map([['default', structuredClone(original)]]);
  const projects = [
    { id: 'default', name: original.name, description: 'Synthetic existing project' },
  ];
  let releaseLoad;
  const loaded = new Promise((resolve) => {
    releaseLoad = resolve;
  });
  if (!holdLoad) releaseLoad();
  let failCreate = false,
    ready = false,
    signedIn = false,
    sequence = 0;
  const allow = (command, count = 1) => permits.set(command, (permits.get(command) || 0) + count);
  const count = (command) => calls.filter((call) => call.command === command).length;
  page.on('pageerror', (error) => issues.push(`pageerror: ${error.message}`));
  // Dirty-page reloads must not hang; only discard confirmations are refused.
  page.on('dialog', async (dialog) => {
    if (dialog.type() === 'beforeunload') await dialog.accept();
    else if (dialog.type() === 'confirm' && /Discard unsaved changes/.test(dialog.message())) {
      await dialog.dismiss();
    } else {
      issues.push(`Unexpected ${dialog.type()}: ${dialog.message()}`);
      await dialog.dismiss();
    }
  });
  context.on('page', (popup) => {
    issues.push(`Unexpected popup: ${popup.url()}`);
    void popup.close();
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('intend-dev-token', 'onboarding-fake-token-not-a-real-credential');
    // Exercise the browser bridge, never a native dispatcher.
    delete window.__TAURI_INTERNALS__;
  });
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.href === GATEWAY) {
      if (req.method() === 'OPTIONS') {
        await route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': '*',
            'access-control-allow-methods': 'POST, OPTIONS',
          },
        });
        return;
      }
      const body = req.postDataJSON();
      calls.push(structuredClone(body));
      const { command, args = {} } = body;
      const json = (value) => route.fulfill({ json: value });
      const reject = (message) =>
        route.fulfill({ status: 409, contentType: 'text/plain', body: message });
      if (
        !['list_projects', 'load_workspace', 'account_configuration', 'account_status'].includes(
          command,
        )
      ) {
        const remaining = permits.get(command) || 0;
        if (!remaining) {
          issues.push(`Unexpected/mutating command: ${command}`);
          await reject(`Regression refused unexpected command: ${command}`);
          return;
        }
        permits.set(command, remaining - 1);
      }
      switch (command) {
        case 'list_projects':
          await json(projects);
          return;
        case 'load_workspace': {
          await loaded;
          const projectId = args.projectId || 'default';
          if (!stored.has(projectId)) {
            issues.push(`Unknown project load: ${projectId}`);
            await reject('Unknown fixture project');
            return;
          }
          await json({
            sessionToken: `fake-project-session-${++sequence}`,
            projectId,
            workspace: stored.get(projectId),
          });
          return;
        }
        case 'create_project': {
          assert.equal(args.name, 'INTEND sample');
          if (failCreate) {
            failCreate = false;
            await reject('Synthetic sample creation refused');
            return;
          }
          const project = {
            id: `sample-${projects.length}`,
            name: args.name,
            description: args.description,
          };
          projects.push(project);
          stored.set(project.id, workspace(project.name, []));
          await json(project);
          return;
        }
        case 'clear_session':
        case 'close_source_folder':
        case 'account_cancel':
          await json(null);
          return;
        case 'account_configuration':
          await json({
            configured,
            signedIn,
            serviceOrigin: 'https://accounts.onboarding.invalid',
            notice: 'Synthetic account service only',
          });
          return;
        case 'account_begin':
          assert.equal(args.provider, 'google');
          await json({ authorizationUrl: AUTH_URL });
          return;
        case 'account_finish':
          signedIn = ready;
          await json({ ready });
          return;
        case 'account_status':
          await json(
            signedIn
              ? {
                  userId: 'synthetic-onboarding-user',
                  displayName: 'Onboarding Fixture',
                  provider: 'google',
                  expiresAt: Math.floor(Date.now() / 1000) + 3600,
                  repoConnected: false,
                }
              : null,
          );
          return;
        default:
          issues.push(`Unimplemented fixture command: ${command}`);
          await reject(`No fixture for ${command}`);
      }
      return;
    }
    if (url.origin === APP && req.method() === 'GET') {
      await route.continue();
      return;
    }
    issues.push(`Blocked non-fixture traffic: ${req.method()} ${url.origin}${url.pathname}`);
    await route.abort('blockedbyclient');
  });
  return {
    context,
    page,
    calls,
    issues,
    stored,
    original,
    projects,
    allow,
    count,
    releaseLoad,
    failNextCreate() {
      failCreate = true;
    },
    consentReady() {
      ready = true;
    },
    async verify() {
      // Let delayed effects/polling surface before examining the strict command ledger.
      await page.waitForTimeout(550);
      assert.deepEqual(issues, [], 'No page errors, external traffic, or unapproved commands');
      assert.deepEqual(
        stored.get('default'),
        original,
        'Existing persisted workspace remains unchanged',
      );
      for (const [command, remaining] of permits)
        assert.equal(remaining, 0, `Unused explicit command permit: ${command}`);
      assert.equal(count('save_workspace'), 0);
    },
  };
}

async function keyboardIsolation(page) {
  const dialog = onboarding(page);
  const focusInside = async () =>
    assert.equal(
      await dialog.evaluate((element) => element.contains(document.activeElement)),
      true,
      'Keyboard focus must stay inside onboarding',
    );
  await focusInside();
  const number = await dialog.locator('button, a[href], input, textarea, summary').count();
  for (let i = 0; i < number + 3; i++) {
    await page.keyboard.press('Tab');
    await focusInside();
  }
  for (let i = 0; i < number + 3; i++) {
    await page.keyboard.press('Shift+Tab');
    await focusInside();
  }
  for (const modifier of ['Control', 'Meta']) {
    for (const key of ['k', 'Alt+n', 's']) {
      await page.keyboard.press(`${modifier}+${key}`);
      await check(page.getByRole('dialog')).toHaveCount(1);
      await check(dialog).toBeVisible();
      await check(page.getByRole('dialog', { name: 'Create request', exact: true })).toHaveCount(0);
      await check(
        page.getByRole('dialog', { name: 'Go to request or destination', exact: true }),
      ).toHaveCount(0);
      await focusInside();
    }
  }
}

async function layoutMatrix(page) {
  // The desktop shell intentionally has a min-width; only the portal is constrained here.
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 700 },
  ]) {
    await page.setViewportSize(viewport);
    for (const theme of ['dark', 'light']) {
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value;
      }, theme);
      const geometry = await onboarding(page).evaluate((dialog) => {
        const overlay = dialog.closest('.onboarding-overlay');
        const rect = dialog.getBoundingClientRect(),
          outer = overlay.getBoundingClientRect();
        const content = dialog.querySelector('.onboarding-content');
        return {
          width: innerWidth,
          height: innerHeight,
          rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
          outer: { left: outer.left, right: outer.right, top: outer.top, bottom: outer.bottom },
          dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
          overlayOverflow: overlay.scrollWidth - overlay.clientWidth,
          contentOverflow: content.scrollWidth - content.clientWidth,
        };
      });
      const label = `${theme} ${viewport.width}x${viewport.height}: ${JSON.stringify(geometry)}`;
      assert.ok(geometry.rect.left >= -1 && geometry.rect.right <= viewport.width + 1, label);
      assert.ok(geometry.rect.top >= -1 && geometry.rect.bottom <= viewport.height + 1, label);
      assert.ok(geometry.outer.left >= -1 && geometry.outer.right <= viewport.width + 1, label);
      assert.ok(geometry.outer.top >= -1 && geometry.outer.bottom <= viewport.height + 1, label);
      assert.ok(
        geometry.dialogOverflow <= 1 &&
          geometry.overlayOverflow <= 1 &&
          geometry.contentOverflow <= 1,
        label,
      );
      await button(onboarding(page), 'Skip for now').scrollIntoViewIfNeeded();
      await check(button(onboarding(page), 'Skip for now')).toBeInViewport();
      // Controls lower down may scroll vertically, but must remain reachable.
      const action = onboarding(page).locator('.onboarding-actions button').last();
      await action.scrollIntoViewIfNeeded();
      await check(action).toBeInViewport();
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
}

const browser = await chromium.launch({ headless: true });
const failures = [],
  passed = [];
async function scenario(name, options, run) {
  const f = await fixture(browser, options);
  try {
    await run(f);
    await f.verify();
    passed.push(name);
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push(name);
    console.error(`FAIL ${name}: ${error.stack || error}`);
    if (f.issues.length) console.error(`  safety failures: ${JSON.stringify(f.issues)}`);
    const focus = await f.page
      .evaluate(() => ({
        tag: document.activeElement?.tagName,
        label: document.activeElement?.getAttribute('aria-label'),
        className: document.activeElement?.className,
      }))
      .catch(() => null);
    console.error(`  active element: ${JSON.stringify(focus)}`);
    console.error(`  command ledger: ${f.calls.map((call) => call.command).join(', ')}`);
  } finally {
    f.releaseLoad();
    await f.context.close();
  }
}

try {
  await scenario(
    'local launch, load gate, honest sign-in, request, tips, reload/replay, keyboard and themes',
    { holdLoad: true },
    async (f) => {
      const { page } = f;
      await page.goto(APP);
      await check.poll(() => f.count('load_workspace')).toBeGreaterThan(0);
      await check(onboarding(page)).toHaveCount(0);
      await completion(page, null);
      f.releaseLoad();
      await check(welcome(page)).toBeVisible();
      await check(welcome(page).getByRole('status')).toContainText(
        'Account sign-in is unavailable',
      );
      await check(button(welcome(page), 'Continue with Google')).toHaveCount(0);
      await check(button(welcome(page), 'Continue with GitHub')).toHaveCount(0);
      await keyboardIsolation(page);
      await layoutMatrix(page);
      assert.equal(f.count('account_begin'), 0, 'No account consent on mount');
      await localTasks(page);
      await completion(page, null);
      await keyboardIsolation(page);
      await layoutMatrix(page);
      await tasks(page)
        .getByRole('button', { name: /Create a request/ })
        .click();
      await createDraft(page);
      await check(page.locator('.getting-started-card')).toBeVisible();
      await button(page.locator('.getting-started-card'), 'Next').click();
      await check(page.locator('.getting-started-eyebrow')).toContainText('2 / 4');
      await button(page.locator('.getting-started-card'), 'Skip tips').click();
      await check(page.locator('.getting-started-card')).toHaveCount(0);
      await completion(page);
      await page.reload();
      await check(page.getByLabel('Request URL', { exact: true })).toHaveValue(
        f.original.requests[0].url,
      );
      await check(onboarding(page)).toHaveCount(0);
      await completion(page);
      await replay(page);
      await page.keyboard.press('Escape');
      await check(onboarding(page)).toHaveCount(0);
      await check(button(page, 'Getting started')).toBeFocused();
      await completion(page);
    },
  );

  await scenario(
    'sample request opens the standard editor as an unsent GET draft',
    {},
    async (f) => {
      const { page } = f;
      await page.goto(APP);
      await localTasks(page);
      await tasks(page)
        .getByRole('button', { name: /Try a sample request/ })
        .click();
      await check(onboarding(page)).toHaveCount(0);
      await check(page.locator('.request-heading .request-title')).toHaveText(
        'Fetch a sample post',
      );
      await check(page.getByLabel('Request URL', { exact: true })).toHaveValue(
        'https://jsonplaceholder.typicode.com/posts/1',
      );
      await check(button(page, 'HTTP method')).toContainText('GET');
      await check(page.getByRole('region', { name: 'First request guide' })).toContainText(
        'Review the URL, then choose Send',
      );
      await check(button(page, 'Save changes')).toBeVisible();
      await check(page.locator('.collection-tree .tree-request')).toHaveCount(2);
      await completion(page);
      assert.equal(f.count('start_request'), 0);
      assert.equal(f.count('create_project'), 0);
    },
  );

  await scenario(
    'import filechooser, real JSON preview, explicit apply, no save/send',
    {},
    async ({ page }) => {
      await page.goto(APP);
      await localTasks(page);
      await tasks(page).getByRole('button', { name: /Import a collection/ }).click();
      const importDialog = page.getByRole('dialog', { name: 'Import into workspace' });
      await check(importDialog).toBeVisible();
      const chooser = page.waitForEvent('filechooser');
      await importDialog.getByRole('button', { name: /^Choose files/ }).click();
      const imported = workspace('Imported fixture', [
        request('imported', 'Reviewed onboarding import'),
      ]);
      imported.requests[0].url = 'https://import.onboarding.invalid/review-only';
      await (
        await chooser
      ).setFiles({
        name: 'onboarding-fixture.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(imported)),
      });
      await check(page.getByRole('heading', { name: 'Review import', exact: true })).toBeVisible();
      const preview = JSON.parse(
        await page.getByLabel('Review JSON', { exact: true }).inputValue(),
      );
      assert.equal(preview.requests[0].name, 'Reviewed onboarding import');
      assert.equal(preview.requests[0].url, imported.requests[0].url);
      await check(
        page
          .locator('.collection-tree .tree-request')
          .filter({ hasText: 'Reviewed onboarding import' }),
      ).toHaveCount(0);
      await button(page, 'Import reviewed workspace').click();
      await check(page.getByRole('heading', { name: 'Review import', exact: true })).toHaveCount(0);
      const row = page
        .locator('.collection-tree .tree-request')
        .filter({ hasText: 'Reviewed onboarding import' });
      await check(row).toBeVisible();
      await row.click();
      await check(page.getByLabel('Request URL', { exact: true })).toHaveValue(
        imported.requests[0].url,
      );
      await check(page.locator('.collection-tree .tree-request')).toHaveCount(2);
      await completion(page);
    },
  );

  await scenario(
    'sample creates separate project; existing workspace retained; drafts stay unsaved/unsent',
    {},
    async (f) => {
      const { page } = f;
      await page.goto(APP);
      await localTasks(page);
      f.allow('create_project');
      f.allow('close_source_folder');
      f.allow('clear_session');
      await tasks(page)
        .getByRole('button', { name: /Explore a sample/ })
        .click();
      await check(page.locator('.request-heading .request-title')).toHaveText('1. Read items');
      await check(page.getByLabel('Request URL', { exact: true })).toHaveValue(
        '{{BASE_URL}}/items',
      );
      await check(page.locator('.collection-tree .tree-request')).toHaveCount(2);
      await check(page.locator('.getting-started-card')).toBeVisible();
      await check(page.locator('.statusbar')).toContainText('unsaved');
      await page
        .locator('.collection-tree .tree-request')
        .filter({ hasText: '2. Create an item' })
        .click();
      await check(page.locator('.request-heading .request-title')).toHaveText(
        '2. Create an item',
      );
      const loads = f.calls.filter((call) => call.command === 'load_workspace');
      assert.equal(loads.at(-1).args.projectId, f.projects[1].id);
      assert.equal(f.projects.length, 2);
      assert.equal(
        f.stored.get(f.projects[1].id).requests.length,
        0,
        'Sample requests are editor drafts, not persisted',
      );
      await completion(page);
      // Reload explicitly discards only synthetic unsaved sample drafts, not the existing project.
      await page.reload();
      await check(page.locator('.request-heading .request-title')).toHaveText(
        'Existing unsent request',
      );
      await check(page.getByLabel('Request URL', { exact: true })).toHaveValue(
        f.original.requests[0].url,
      );
      await check(page.locator('.collection-tree .tree-request')).toHaveCount(1);
      await check(onboarding(page)).toHaveCount(0);
    },
  );

  await scenario(
    'sample failure and dirty-switch refusal do not falsely complete or lose drafts',
    {},
    async (f) => {
      const { page } = f;
      await page.goto(APP);
      await localTasks(page);
      f.failNextCreate();
      f.allow('create_project');
      await tasks(page)
        .getByRole('button', { name: /Explore a sample/ })
        .click();
      await check(tasks(page).getByRole('alert')).toContainText(
        'Synthetic sample creation refused',
      );
      await completion(page, null);
      assert.equal(f.count('clear_session'), 0);
      assert.equal(f.projects.length, 1);
      // Dismiss to edit, then replay as an incomplete first-run to exercise dirty-work refusal.
      await page.keyboard.press('Escape');
      await button(page, 'New request').click();
      await createDraft(page);
      await renameRequest(page, 'My unsaved onboarding draft');
      await page
        .getByLabel('Request URL', { exact: true })
        .fill('https://draft.onboarding.invalid/do-not-send');
      await page.evaluate((key) => localStorage.removeItem(key), STORAGE);
      await replay(page);
      await localTasks(page);
      const loadsBeforeRefusal = f.count('load_workspace');
      f.allow('create_project');
      await tasks(page)
        .getByRole('button', { name: /Explore a sample/ })
        .click();
      await check(tasks(page).getByRole('alert')).toContainText(
        'Your current workspace was not replaced',
      );
      await completion(page, null);
      assert.equal(f.count('clear_session'), 0, 'Refused switch must not clear the active session');
      assert.equal(
        f.count('load_workspace'),
        loadsBeforeRefusal,
        'Refused switch must not open the sample project',
      );
      assert.equal(f.projects.length, 2);
      await button(tasks(page), 'Retry').click();
      await check(tasks(page).getByRole('alert')).toContainText(
        'Your current workspace was not replaced',
      );
      await completion(page, null);
      assert.equal(
        f.count('create_project'),
        2,
        'Retry reuses the pending sample instead of creating duplicates',
      );
      await page.keyboard.press('Escape');
      await check(page.locator('.request-heading .request-title')).toHaveText(
        'My unsaved onboarding draft',
      );
      await check(page.getByLabel('Request URL', { exact: true })).toHaveValue(
        'https://draft.onboarding.invalid/do-not-send',
      );
      await check(page.locator('.collection-tree .tree-request')).toHaveCount(2);
    },
  );

  await scenario(
    'configured account: explicit prepare/review/check, cancel/retry, ready identity, tasks',
    { configured: true },
    async (f) => {
      const { page } = f;
      await page.goto(APP);
      await check(button(welcome(page), 'Continue with Google')).toBeEnabled();
      await button(welcome(page), 'Continue with GitHub').click();
      const github = page.getByRole('dialog', { name: 'Continue with GitHub', exact: true });
      await check(button(github, 'Prepare GitHub sign-in')).toBeVisible();
      await check(button(github, 'Prepare Google sign-in')).toHaveCount(0);
      await button(github, 'Back').click();
      assert.equal(f.count('account_begin'), 0);
      await button(welcome(page), 'Continue with Google').click();
      const dialog = page.getByRole('dialog', { name: 'Continue with Google', exact: true });
      await check(dialog.getByRole('heading', { name: 'Your account', exact: true })).toBeVisible();
      await check(button(dialog, 'Prepare Google sign-in')).toBeVisible();
      assert.equal(f.count('account_begin'), 0, 'Entering the account view cannot begin consent');
      await keyboardIsolation(page);
      await layoutMatrix(page);
      f.allow('account_begin');
      await button(dialog, 'Prepare Google sign-in').click();
      await check(dialog.getByText('Review sign-in destination', { exact: true })).toBeVisible();
      await check(dialog.getByRole('link', { name: 'Open sign-in in browser' })).toHaveAttribute(
        'href',
        AUTH_URL,
      );
      await dialog.getByText('Inspect exact authorization URL', { exact: true }).click();
      await check(dialog.getByLabel('Sign-in authorization URL')).toHaveValue(AUTH_URL);
      assert.equal(f.count('account_finish'), 0, 'Review must not auto-exchange or poll');
      await layoutMatrix(page);
      f.allow('account_finish');
      await button(dialog, 'Check completed sign-in').click();
      await check(dialog).toContainText('Consent is not complete. Nothing else was sent.');
      await completion(page, null);
      f.allow('account_cancel');
      await button(dialog, 'Cancel sign-in').click();
      await check(button(dialog, 'Prepare Google sign-in')).toBeVisible();
      f.allow('account_begin');
      await button(dialog, 'Prepare Google sign-in').click();
      await check(dialog.getByText('Review sign-in destination', { exact: true })).toBeVisible();
      f.consentReady();
      f.allow('account_finish');
      await button(dialog, 'Check completed sign-in').click();
      await check(dialog).toContainText(
        'Account connected. No workspace upload or repository authorization occurred',
      );
      assert.equal(f.count('account_status'), 1, 'Ready sign-in must verify the mocked identity');
      await completion(page, null);
      await button(dialog, 'Continue to setup').click();
      await check(tasks(page)).toBeVisible();
      await button(tasks(page), 'Skip for now').click();
      await check(onboarding(page)).toHaveCount(0);
      await completion(page);
      assert.equal(f.count('account_begin'), 2);
      assert.equal(f.count('account_finish'), 2);
      assert.equal(f.count('account_cancel'), 1);
    },
  );
} finally {
  await browser.close();
  clearTimeout(deadline);
}
console.log(
  `Onboarding regression: ${passed.length} passed, ${failures.length} failed. All data synthetic; no save/send/model/share commands permitted.`,
);
if (failures.length) process.exitCode = 1;
