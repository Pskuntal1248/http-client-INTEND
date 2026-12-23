import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1400 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'Socket.IO', exact: true }).click();
await p.getByLabel('Socket.IO endpoint').fill('ws://127.0.0.1:4323/socket.io/');
await p.getByLabel('Socket.IO namespace').fill('/admin');
await p.getByLabel('Request Socket.IO acknowledgement').check();
await p.getByLabel('Socket.IO event').fill('fixture');
await p.getByLabel('Socket.IO arguments').fill('["fixture-private-雪"]');
await p.getByRole('button', { name: 'Review exact Socket.IO event', exact: true }).click();
await p.getByLabel('Socket.IO review').waitFor();
if (fs.existsSync(join(out, 'socketio-received.txt'))) throw Error('Review sent');
await p.getByRole('button', { name: 'Decline Socket.IO event', exact: true }).click();
if (fs.existsSync(join(out, 'socketio-received.txt'))) throw Error('Decline sent');
await p.getByRole('button', { name: 'Review exact Socket.IO event', exact: true }).click();
await p.getByLabel('Socket.IO review').waitFor();
await p
  .getByRole('button', { name: 'Decline Socket.IO event', exact: true })
  .scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'socketio-namespace-review.png') });
await p.getByLabel('Approve Socket.IO event').check();
await p.getByRole('button', { name: 'Send reviewed Socket.IO event', exact: true }).click();
await p.waitForFunction(() =>
  document
    .querySelector('[aria-label="Socket.IO result"]')
    ?.value.includes('acknowledgement-received'),
);
const received = fs.readFileSync(join(out, 'socketio-received.txt'), 'utf8');
if (received !== '42/admin,1["fixture","fixture-private-雪"]')
  throw Error('Wire differsfromreview');
await p.screenshot({ path: join(out, 'socketio-namespace-result.png') });
await b.close();
