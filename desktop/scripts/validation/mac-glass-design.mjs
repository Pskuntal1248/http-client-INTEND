import { chromium } from 'playwright-core';
import { join } from 'node:path';
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
await p.addInitScript(
  (t) => sessionStorage.setItem('intend-dev-token', t),
  process.env.INTEND_DEV_TOKEN,
);
await p.goto('http://127.0.0.1:1420');
await p.waitForTimeout(600);
await p.getByRole('button', { name: 'Send', exact: true }).click();
await p.waitForTimeout(650);
await p.addStyleTag({
  content: `html{background:#3b3432}body{background:transparent;padding:30px 22px 24px}.app-shell{height:calc(100vh - 54px);border:1px solid #7776;border-radius:17px;background:#322f2cb3;box-shadow:0 15px 45px #0007}.titlebar{background:#3c373480!important;backdrop-filter:blur(22px);border-bottom:0}.sidebar{background:#423c3880!important;backdrop-filter:blur(24px);border:0}.sidebar .rail>button.selected{background:#ffffff16!important;color:#eee}.editor-workspace,main,.section-explorer{background:#141414!important}.statusbar{background:#2d292780!important;backdrop-filter:blur(18px)}.actual-logo{max-width:35px!important;max-height:62px!important}.sidebar-brand{height:77px!important;display:flex;justify-content:flex-start;align-items:center;padding-left:14px!important}.titlebar:after{content:'MAC MATERIAL CONCEPT · CSS SIMULATION ONLY · NATIVE EFFECT NOT TESTED';position:absolute;left:50%;transform:translateX(-50%);font-size:8px;letter-spacing:.7px;color:#b9b3ae;pointer-events:none}.workflow-preview-launch{display:none!important}`,
});
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'mac-glass-expanded.png'),
  fullPage: true,
});
await p.getByTitle('Collapse sidebar').click();
await p.screenshot({
  path: join(process.env.INTEND_TEST_OUTPUT, 'mac-glass-collapsed.png'),
  fullPage: true,
});
await b.close();
