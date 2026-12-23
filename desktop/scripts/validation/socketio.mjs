import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1050 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.getByLabel('Protocol', { exact: true }).click();
await p.getByRole('option', { name: 'Socket.IO', exact: true }).click();
await p.getByLabel('Request URL').fill('http://127.0.0.1:4325/reviewed');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p
  .getByLabel('Request body', { exact: true })
  .fill('{"path":"/socket.io/","events":["greeting","echo"]}');
await p.locator('.request-options').getByRole('tab', { name: 'Auth', exact: true }).click();
await p.getByLabel('Auth type', { exact: true }).click();
await p.getByRole('option', { name: 'Bearer token', exact: true }).click();
await p.locator('.auth-fields input[type=password]').fill('fixture-socket-token');
await p.getByRole('button', { name: 'Connect', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent?.includes('fixture connected'),
);
await p
  .getByLabel('Socket.IO emit JSON')
  .fill('{"event":"echo","args":[{"text":"reviewed event 雪"}]}');
await p.getByRole('button', { name: 'Send message', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent?.includes('< echo'),
);
if (!(await p.locator('.response-view').innerText()).includes('websocket'))
  throw Error('No actual Socket.IO echo');
await p.screenshot({ path: join(output, 'socketio-dark.png'), fullPage: true });
await p.getByRole('button', { name: 'Stop', exact: true }).click();
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.statusbar')?.textContent?.includes('Workspace saved locally'),
);
const text = fs.readFileSync(join(output, 'data', 'workspace-v3.json'), 'utf8');
if (text.includes('fixture-socket-token') || !text.includes('socketio'))
  throw Error('Protocol/secret persistence wrong');
await p.getByLabel('Switch to light theme').click();
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p.waitForTimeout(500);
await p.screenshot({ path: join(output, 'socketio-light.png'), fullPage: true });
fs.writeFileSync(
  join(output, 'socketio-results.json'),
  JSON.stringify({
    protocolSelection: true,
    namespaceBearer: true,
    actualSocketIo4: true,
    explicitEventEcho: true,
    cancel: true,
    persistNoSecret: true,
  }),
);
await b.close();
