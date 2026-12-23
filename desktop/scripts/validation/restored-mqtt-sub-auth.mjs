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
await p.locator('.request-options').getByRole('tab', { name: 'MQTT', exact: true }).click();
await p.getByLabel('MQTT subscription endpoint').fill('mqtt://127.0.0.1:4321');
await p.getByLabel('MQTT subscription username').fill('fixture-user');
await p.getByLabel('MQTT subscription password').fill('fixture-broker-secret');
await p.getByLabel('MQTT subscription topic').fill('fixture/topic');
await p.getByRole('button', { name: 'Review exact MQTT subscription', exact: true }).click();
await p.getByLabel('MQTT subscription review').waitFor();
if (fs.existsSync(join(out, 'mqtt-sub-received.txt'))) throw Error('Reviewsent');
await p.getByRole('button', { name: 'Decline MQTT subscription', exact: true }).click();
if (fs.existsSync(join(out, 'mqtt-sub-received.txt'))) throw Error('Declinesent');
await p.getByRole('button', { name: 'Review exact MQTT subscription', exact: true }).click();
await p.getByLabel('MQTT subscription review').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mqtt-sub-auth-review.png') });
await p.getByLabel('Approve MQTT subscription').check();
await p.getByRole('button', { name: 'Start reviewed MQTT subscription', exact: true }).click();
await p.waitForFunction(() =>
  document
    .querySelector('[aria-label="MQTT subscription result"]')
    ?.value.includes('one-message-received'),
);
const result = JSON.parse(await p.getByLabel('MQTT subscription result').inputValue());
if (
  result.payload !== 'fixture-private-sub-message' ||
  !result.retained ||
  fs.readFileSync(join(out, 'mqtt-sub-received.txt'), 'utf8') !== 'fixture/topic'
)
  throw Error('Receiptwrong');
await p.getByLabel('MQTT subscription result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'mqtt-sub-auth-result.png') });
if (JSON.parse(fs.readFileSync(join(out, 'mqtt-auth-wire.json'), 'utf8')).passwordPresent !== true)
  throw Error('Subscriptionauthmissing');
await p.keyboard.press('Control+s');
if (fs.readFileSync(join(out, 'data/workspace-v3.json'), 'utf8').includes('fixture-broker-secret'))
  throw Error('Passwordpersisted');
await b.close();
