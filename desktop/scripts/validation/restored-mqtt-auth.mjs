import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'MQTT', exact: true }).click();
await p.getByLabel('MQTT endpoint').fill('mqtt://127.0.0.1:4321');
await p.getByLabel('MQTT publish username').fill('fixture-user');
await p.getByLabel('MQTT publish password').fill('fixture-broker-secret');
await p.getByLabel('MQTT QoS').selectOption('1');
await p.getByLabel('MQTT topic').fill('fixture/topic');
await p.getByLabel('MQTT payload').fill('fixture-private-雪');
await p.getByRole('button', { name: 'Review exact MQTT publish', exact: true }).click();
await p.getByLabel('MQTT review').waitFor();
if (fs.existsSync(join(out, 'mqtt-received.json'))) throw Error('Review sent');
const review = await p.getByLabel('MQTT review').inputValue();
if (
  review.includes('fixture-broker-secret') ||
  !review.includes('fixture-user') ||
  !review.includes('Session password sent')
)
  throw Error('Reviewcredentialbad');
await p.getByRole('button', { name: 'Decline MQTT publish', exact: true }).click();
if (fs.existsSync(join(out, 'mqtt-received.json'))) throw Error('Decline sent');
await p.getByRole('button', { name: 'Review exact MQTT publish', exact: true }).click();
await p.getByLabel('MQTT review').waitFor();
await p.getByLabel('MQTT review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mqtt-auth-review.png') });
await p.getByLabel('Approve MQTT publish').check();
await p.getByRole('button', { name: 'Send reviewed MQTT publish', exact: true }).click();
await p.waitForFunction(() =>
  document
    .querySelector('[aria-label="MQTT result"]')
    ?.value.includes('broker-acknowledged-not-subscriber-confirmed'),
);
const received = JSON.parse(fs.readFileSync(join(out, 'mqtt-received.json')));
if (
  received.qos !== 1 ||
  received.topic !== 'fixture/topic' ||
  received.payload !== 'fixture-private-雪'
)
  throw Error('Wire differsfromreview');
await p.screenshot({ path: join(out, 'mqtt-auth-result.png') });
const auth = JSON.parse(fs.readFileSync(join(out, 'mqtt-auth-wire.json'), 'utf8'));
if (auth.username !== 'fixture-user' || !auth.passwordPresent) throw Error('Authwirewrong');
await p.keyboard.press('Control+s');
const workspace = fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8');
if (workspace.includes('fixture-broker-secret') || workspace.includes('fixture-user'))
  throw Error('Authpersisted');
await b.close();
