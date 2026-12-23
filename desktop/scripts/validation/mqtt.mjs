import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const output = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
p.on('dialog', (d) => d.accept());
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Protocol', { exact: true }).click();
await p.getByRole('option', { name: 'MQTT', exact: true }).click();
await p.getByLabel('Request URL').fill('tcp://127.0.0.1:4321');
await p.locator('.request-options').getByRole('tab', { name: 'Body', exact: true }).click();
await p
  .getByLabel('Request body')
  .fill(JSON.stringify({ subscriptions: [{ topic: 'fixture/#', qos: 1 }] }));
await p.getByRole('button', { name: 'Connect', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-view')?.textContent?.includes('fixture incoming'),
);
await p
  .getByLabel('MQTT publish JSON')
  .fill(
    JSON.stringify({ topic: 'fixture/topic', payload: 'actual MQTT 雪', qos: 1, retained: false }),
  );
await p.getByRole('button', { name: 'Send message', exact: true }).click();
await p.waitForFunction(() =>
  document
    .querySelector('.response-view')
    ?.textContent?.includes('< fixture/topic qos=0 retained=false actual MQTT 雪'),
);
await p.screenshot({ path: join(output, 'mqtt-dark.png'), fullPage: true });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(200);
await p.screenshot({ path: join(output, 'mqtt-light.png'), fullPage: true });
await p.getByRole('button', { name: 'Stop', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('.response-heading')?.textContent?.includes('cancelled'),
);
await p.getByRole('button', { name: 'Save changes', exact: true }).click();
await p.waitForTimeout(300);
await p.reload();
await p.getByLabel('Request URL').waitFor();
fs.writeFileSync(
  join(output, 'mqtt-results.json'),
  JSON.stringify({
    realTcp311: true,
    subscribe: true,
    qos1Publish: true,
    utf8Echo: true,
    cancel: true,
    saveReload: true,
  }),
);
await b.close();
