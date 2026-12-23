import { chromium, expect } from '@playwright/test';

// Intercept the gateway so this regression never modifies a real workspace.
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  // This regression exercises connection recovery, not the first-run onboarding flow.
  await page.addInitScript(() => {
    localStorage.setItem('intend-onboarding', JSON.stringify({ version: 1, completed: true }));
  });
  const errors = [],
    commands = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('http://127.0.0.1:4319/command', async (route) => {
    const request = route.request();
    const headers = {
      'Access-Control-Allow-Origin': 'http://127.0.0.1:1420',
      'Access-Control-Allow-Headers': 'authorization,content-type',
      'Access-Control-Allow-Methods': 'POST,OPTIONS',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (request.headers().authorization !== 'Bearer regression-token') {
      await route.fulfill({ status: 401, headers, body: 'Invalid development token' });
      return;
    }
    const { command } = request.postDataJSON();
    commands.push(command);
    const body =
      command === 'load_workspace'
        ? {
            sessionToken: 'regression-session',
            projectId: 'default',
            workspace: {
              version: 1,
              name: 'Regression workspace',
              requests: [],
              environments: [{ id: 'local', name: 'Local', values: [] }],
              selectedEnvironment: 'local',
            },
          }
        : [];
    await route.fulfill({ headers, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('http://127.0.0.1:1420');
  const openNew = () => page.getByRole('button', { name: 'New request', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create request', exact: true });
  for (const token of ['invalid-token', 'regression-token']) {
    await openNew();
    await expect(dialog.getByRole('alert')).toContainText('Workspace unavailable');
    await expect(
      dialog.getByRole('button', { name: 'Create request', exact: true }),
    ).toBeDisabled();
    await dialog.getByRole('button', { name: 'Connect development gateway', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Development token', exact: true });
    await expect(input).toBeVisible();
    await input.fill(token);
    await Promise.all([page.waitForEvent('load'), input.press('Tab')]);
  }
  for (const protocol of [
    'HTTP',
    'GraphQL',
    'Server-sent events',
    'WebSocket',
    'gRPC',
    'Socket.IO',
    'MQTT',
    'AI',
  ]) {
    await openNew();
    await dialog
      .getByRole('button', {
        name: new RegExp('^' + protocol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' '),
      })
      .click();
    await dialog.getByRole('button', { name: 'Create request', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Request URL', exact: true })).toBeVisible();
    await expect(page.locator('.request-heading .request-title')).toHaveText(
      'Untitled request',
    );
  }
  await expect(page.locator('footer.statusbar')).toContainText('8 requests');
  expect(commands.every((command) => ['list_projects', 'load_workspace'].includes(command))).toBe(
    true,
  );
  expect(errors).toEqual([]);
  console.log(
    'PASS: missing/invalid token blocks creation with recovery; connecting restores all eight request types; no sends or saves.',
  );
} finally {
  await browser.close();
}
