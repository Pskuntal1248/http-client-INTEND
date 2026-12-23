import { renameRequest } from './request-actions.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT;
if (!output) throw Error('Use the validation runner');
const browser = await chromium.launch({ headless: true });
const results = [];
const request = {
  id: 'one',
  name: 'BEFORE_SAVE',
  collection: 'Audit',
  protocol: 'http',
  method: 'GET',
  url: 'http://127.0.0.1:4320/projects',
  headers: [],
  params: [],
  body: '',
  variables: '{}',
  auth: { kind: 'none', username: '', secret: '' },
  assertions: [],
  captures: [],
  notes: '',
};
const workspace = {
  version: 1,
  name: 'Test',
  selectedEnvironment: 'local',
  environments: [{ id: 'local', name: 'Local', values: [] }],
  requests: [request],
};
async function setup(handler) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript(() =>
    sessionStorage.setItem('intend-dev-token', 'development-only-test-token-long-enough'),
  );
  await page.route('http://127.0.0.1:4319/command', async (route) => {
    const { command, args } = route.request().postDataJSON();
    const reply = await handler(command, args);
    if (reply === undefined) return route.fulfill({ json: null });
    await route.fulfill(reply);
  });
  await page.goto('http://127.0.0.1:1420');
  await page.waitForTimeout(200);
  return page;
}
const check = (ok, message) => {
  if (!ok) throw Error(message);
  results.push(message);
};
let pLoading = await setup(async (name) => {
  if (name === 'load_workspace') {
    await new Promise((r) => setTimeout(r, 1000));
    return { json: { sessionToken: 'fixture-session', workspace } };
  }
  return { json: null };
});
check(
  await pLoading.getByRole('status').filter({ hasText: 'Opening local workspace' }).isVisible(),
  'initial load blocks editing before saved data arrives',
);
await pLoading.waitForTimeout(1100);
check(
  (await pLoading.locator('.request-heading .request-title').innerText()) === 'BEFORE_SAVE',
  'initial saved workspace preserved',
);
await pLoading.close();
let saves = 0;
let p = await setup(async (name) => {
  if (name === 'load_workspace') return { status: 400, body: 'Corrupt workspace' };
  if (name === 'save_workspace') saves++;
  return { json: null };
});
check(
  await p.getByRole('button', { name: 'Saved locally', exact: true }).isDisabled(),
  'save blocked after load failure',
);
check(saves === 0, 'no empty overwrite on load failure');
await p.close();
let saved;
p = await setup(async (name, args) => {
  if (name === 'load_workspace') return { json: { sessionToken: 'fixture-session', workspace } };
  if (name === 'save_workspace') {
    saved = args.workspace;
    await new Promise((r) => setTimeout(r, 600));
  }
  return { json: null };
});
await renameRequest(p, 'BEFORE_SAVE_CHANGED');
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await renameRequest(p, 'AFTER_SAVE_STARTED');
await p.waitForTimeout(800);
check(saved.requests[0].name === 'BEFORE_SAVE_CHANGED', 'save used intended snapshot');
check(
  await p.getByRole('button', { name: 'Save changes', exact: true }).isVisible(),
  'newer edits remain dirty after save',
);
check(
  (await p.locator('.statusbar').innerText()).includes('newer changes are still unsaved'),
  'save snapshot notice truthful',
);
await p.close();
let starts = 0;
p = await setup(async (name, args) => {
  if (name === 'load_workspace') return { json: { sessionToken: 'fixture-session', workspace } };
  if (name === 'set_secret') {
    await new Promise((r) => setTimeout(r, 150));
    return { json: null };
  }
  if (name === 'start_request') {
    starts++;
    return { json: 'run1' };
  }
  if (name === 'poll_run')
    return {
      json: {
        id: 'run1',
        requestId: 'one',
        state: 'running',
        status: 0,
        headers: [],
        body: '',
        elapsedMs: 0,
        bytes: 0,
        events: [],
        error: '',
        tests: [],
      },
    };
  return { json: null };
});
await p.getByRole('button', { name: 'Send', exact: true }).dblclick();
await p.waitForTimeout(600);
check(starts === 1, 'rapid duplicate Send starts once');
await p.close();
p = await setup(async (name) => {
  if (name === 'load_workspace') return { json: { sessionToken: 'fixture-session', workspace } };
  return { json: null };
});
await p.setInputFiles('input[type=file]:not([webkitdirectory])', {
  name: 'incoming.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      ...workspace,
      requests: [{ ...request, id: 'new', url: '{{BASE_URL}}/private' }],
      environments: [
        {
          id: 'local',
          name: 'Local',
          values: [
            { key: 'BASE_URL', value: 'https://wrong.example', enabled: true, secret: false },
          ],
        },
      ],
    }),
  ),
});
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
check(
  (await p.locator('.statusbar').innerText()).includes('different settings'),
  'environment collision explicitly rejected',
);
await p.locator('.modal-feedback').filter({ hasText: 'different settings' }).waitFor();
await p.screenshot({ path: join(output, 'import-error-visible.png'), fullPage: true });
check(
  (await p.locator('.tree-request').count()) === 1,
  'collision import does not mutate requests',
);
await p.close();
p = await setup(async (name) => {
  if (name === 'load_workspace') return { json: { sessionToken: 'fixture-session', workspace } };
  return { json: null };
});
const incoming = {
  ...workspace,
  selectedEnvironment: 'incoming-env',
  requests: [{ ...request, id: 'pinned-import', url: '{{BASE_URL}}/private' }],
  environments: [
    {
      id: 'incoming-env',
      name: 'Incoming',
      values: [
        { key: 'BASE_URL', value: 'https://incoming.example', enabled: true, secret: false },
      ],
    },
  ],
};
await p.setInputFiles('input[type=file]:not([webkitdirectory])', {
  name: 'incoming.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(incoming)),
});
await p.getByRole('button', { name: 'Import reviewed workspace' }).click();
check(
  (await p.getByLabel('Active environment').innerText()).includes('Incoming'),
  'imported request pins incoming selected environment',
);
await p.close();

let secretStarted = false;
let loadB = 0;
p = await setup(async (name, args) => {
  if (name === 'list_projects')
    return {
      json: [
        { id: 'default', name: 'Test', description: 'A' },
        { id: 'B', name: 'Other', description: 'B' },
      ],
    };
  if (name === 'load_workspace') {
    if (args.projectId === 'B') {
      loadB++;
      return {
        json: { sessionToken: 'B', workspace: { ...workspace, name: 'Other', requests: [] } },
      };
    }
    return { json: { sessionToken: 'A', workspace } };
  }
  if (name === 'set_secret') {
    secretStarted = true;
    await new Promise((r) => setTimeout(r, 800));
  }
  if (name === 'start_request') return { json: 'run1' };
  if (name === 'poll_run')
    return {
      json: {
        id: 'run1',
        requestId: 'one',
        state: 'running',
        status: 0,
        headers: [],
        body: '',
        elapsedMs: 0,
        bytes: 0,
        events: [],
        error: '',
        tests: [],
      },
    };
  return { json: null };
});
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(100);
await p.getByRole('button', { name: /Test.*LOCAL PROJECT/ }).click();
await p.getByRole('button', { name: /Other.*B/ }).click();
check(secretStarted && loadB === 0, 'project switch blocked during delayed secret sync');
await p.close();
p = await setup(async (name, args) => {
  if (name === 'list_projects')
    return {
      json: [
        { id: 'default', name: 'Test', description: 'A' },
        { id: 'B', name: 'Other', description: 'B' },
      ],
    };
  if (name === 'load_workspace') {
    if (args.projectId === 'B') {
      await new Promise((r) => setTimeout(r, 900));
      return {
        json: { sessionToken: 'B', workspace: { ...workspace, name: 'Other', requests: [] } },
      };
    }
    return { json: { sessionToken: 'A', workspace } };
  }
  return { json: null };
});
await p.getByRole('button', { name: /Test.*LOCAL PROJECT/ }).click();
await p.getByRole('button', { name: /Other.*B/ }).click();
await p.waitForTimeout(100);
check(await p.getByRole('alert').isVisible(), 'project transition displays blocking overlay');
await p.screenshot({ path: join(output, 'project-transition.png'), fullPage: true });
await p.locator('.tree-request.current').focus();
await p.keyboard.type('SHOULD_NOT_EDIT');
check(
  (await p.locator('.request-heading .request-title').innerText()) === 'BEFORE_SAVE',
  'keyboard edits blocked during delayed project load',
);
await p.waitForTimeout(1000);
check(
  await p.getByRole('button', { name: /Other.*LOCAL PROJECT/ }).isVisible(),
  'delayed target project opens',
);
await p.close();

let startsForPoll = 0,
  oldPolls = 0;
p = await setup(async (name, args) => {
  if (name === 'load_workspace') return { json: { sessionToken: 'A', workspace } };
  if (name === 'start_request') return { json: ++startsForPoll === 1 ? 'old-run' : 'new-run' };
  if (name === 'poll_run') {
    const run = {
      id: args.id,
      requestId: 'one',
      state: 'complete',
      status: 200,
      headers: [],
      body: args.id === 'old-run' ? 'OLD_RESPONSE' : 'NEW_RESPONSE',
      elapsedMs: 1,
      bytes: 3,
      events: [],
      error: '',
      tests: [],
    };
    if (args.id === 'old-run') {
      oldPolls++;
      if (oldPolls === 1) await new Promise((r) => setTimeout(r, 1500));
    }
    return { json: run };
  }
  return { json: null };
});
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(1150);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(1800);
check(startsForPoll === 2, 'new run starts after completed old run');
check(
  (await p.locator('.response-view').innerText()).includes('NEW_RESPONSE'),
  'late old poll cannot replace newer run response',
);
await p.close();
await browser.close();
fs.writeFileSync(join(output, 'ui-race-results.json'), JSON.stringify(results, null, 2));
