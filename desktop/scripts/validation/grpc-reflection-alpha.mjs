import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
const out = process.env.INTEND_TEST_OUTPUT,
  b = await chromium.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox'],
  }),
  p = await b.newPage({ viewport: { width: 1440, height: 1060 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.getByLabel('Request URL').waitFor();
await p.locator('.request-options').getByRole('tab', { name: 'gRPC', exact: true }).click();
await p.getByLabel('gRPC endpoint', { exact: true }).fill('http://127.0.0.1:4322');
await p.getByLabel('Use gRPC bearer').check();
await p.getByLabel('gRPC bearer token').fill('fixture-reflection-secret');
await p.getByText('Server reflection (explicit network review)', { exact: true }).click();
await p.getByLabel('gRPC reflection protocol').selectOption('v1alpha');
const before = await p.getByLabel('gRPC request JSON').inputValue();
const calls = () =>
  fs.existsSync(join(out, 'reflection-calls.txt'))
    ? fs.readFileSync(join(out, 'reflection-calls.txt'), 'utf8').trim().split('\n')
    : [];
await p.getByRole('button', { name: 'Review exact reflection query', exact: true }).click();
await p.getByLabel('gRPC reflection review').waitFor();
if (calls().length) throw Error('Review sent traffic');
if (
  !(await p.getByLabel('gRPC reflection review').inputValue()).includes(
    'grpc.reflection.v1alpha.ServerReflection',
  )
)
  throw Error('Wrong protocol review');
if (
  (await p.getByLabel('gRPC reflection review').inputValue()).includes('fixture-reflection-secret')
)
  throw Error('Leaked bearer');
await p.getByLabel('Approve gRPC reflection').check();
await p.getByRole('button', { name: 'Send reviewed reflection query', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="gRPC reflection result"]')?.value.includes('fixture.Echo'),
);
if (
  calls().length !== 1 ||
  !calls()[0].startsWith('grpc.reflection.v1alpha.ServerReflection/') ||
  !calls()[0].endsWith('auth=true')
)
  throw Error('Wrong list query or auth');
await p.getByLabel('gRPC reflected services').selectOption('fixture.Echo');
await p.getByRole('button', { name: 'Review exact reflection query', exact: true }).click();
await p.getByLabel('gRPC reflection review').waitFor();
if (calls().length !== 1) throw Error('Implicit descriptor lookup');
await p.getByLabel('Approve gRPC reflection').check();
await p.getByRole('button', { name: 'Send reviewed reflection query', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="gRPC reflection result"]')?.value.includes('Loaded locally'),
);
await p.waitForFunction(
  () => document.querySelector('[aria-label="gRPC method"]')?.value === 'fixture.Echo/Say',
);
if (
  calls().length !== 2 ||
  fs.existsSync(join(out, 'reflection-application.txt')) ||
  (await p.getByLabel('gRPC request JSON').inputValue()) !== before
)
  throw Error('Unapproved app call or request edit');
await p.getByRole('separator', { name: 'Resize request and response', exact: true }).focus();
for (let i = 0; i < 20; i++) await p.keyboard.press('ArrowDown');
await p.getByLabel('gRPC reflection result').scrollIntoViewIfNeeded();
await p.screenshot({ path: join(out, 'grpc-reflection-alpha-dark.png') });
await p.getByLabel('Switch to light theme').click();
await p.waitForTimeout(1000);
await p.screenshot({ path: join(out, 'grpc-reflection-alpha-light.png') });
await p.getByLabel('gRPC request JSON').fill('{"text":"reflection-fixture-雪"}');
await p.getByRole('button', { name: 'Review exact gRPC call', exact: true }).click();
await p.getByLabel('gRPC review', { exact: true }).waitFor();
if (calls().length !== 2) throw Error('App review sent traffic');
await p.getByLabel('Approve gRPC call', { exact: true }).check();
await p.getByRole('button', { name: 'Send reviewed gRPC call', exact: true }).click();
await p.waitForFunction(() =>
  document.querySelector('[aria-label="gRPC result"]')?.value.includes('reflection-fixture-雪'),
);
if (calls().length !== 3 || !fs.existsSync(join(out, 'reflection-application.txt')))
  throw Error('Explicit app call failed');
await b.close();
