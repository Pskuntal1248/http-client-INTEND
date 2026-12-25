import { chromium } from '@playwright/test';
import fs from 'node:fs';
fs.mkdirSync('qa-results', { recursive: true });
const b = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
const results = [];
const check = (v, s) => {
  if (!v) throw Error(s);
  results.push(s);
};
let p = await b.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
await p.goto('http://127.0.0.1:3000');
await p.locator('.film').scrollIntoViewIfNeeded();
await p.waitForTimeout(400);
check(
  await p.locator('.film video').evaluate((v) => v.paused),
  'Reduced motion disables video autoplay',
);
await p.getByRole('button', { name: 'Play film', exact: true }).click();
await p.waitForTimeout(500);
check(
  await p.locator('.film video').evaluate((v) => v.currentTime > 0),
  'Explicit video play works',
);
await p.getByRole('button', { name: 'Pause film', exact: true }).click();
check(await p.locator('.film video').evaluate((v) => v.paused), 'Explicit video pause works');
await p.close();
p = await b.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
await p.route('**/landing/INTEND-demo.mp4', async (r) => {
  await new Promise((x) => setTimeout(x, 4000));
  await r.continue();
});
await p.goto('http://127.0.0.1:3000', { waitUntil: 'domcontentloaded' });
await p.locator('.film').scrollIntoViewIfNeeded();
await p.locator('.film-loading').waitFor();
await p.screenshot({ path: 'qa-results/video-loading-mobile.png' });
check(
  (await p
    .locator('.loading-mark span')
    .first()
    .evaluate((e) => getComputedStyle(e).animationName)) === 'none',
  'Reduced motion keeps loader static',
);
await p.locator('.film-loading').waitFor({ state: 'hidden' });
check(
  await p.locator('.film video').evaluate((v) => v.readyState >= 2),
  'Delayed video replaces loader when ready',
);
await p.close();
p = await b.newPage({ viewport: { width: 1280, height: 900 } });
await p.route('**/landing/INTEND-demo.mp4', (r) => r.abort());
await p.goto('http://127.0.0.1:3000');
await p.locator('.film').scrollIntoViewIfNeeded();
await p.getByRole('button', { name: 'Retry film' }).waitFor();
await p.screenshot({ path: 'qa-results/video-error-desktop.png' });
check(
  await p.getByRole('link', { name: 'Open video directly' }).isVisible(),
  'Failed media offers direct link and retry',
);
await p.close();
await b.close();
fs.writeFileSync('qa-results/media-results.json', JSON.stringify(results, null, 2));
