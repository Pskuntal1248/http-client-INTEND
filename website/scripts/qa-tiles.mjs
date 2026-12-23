import { chromium } from '@playwright/test';
import fs from 'node:fs';
fs.mkdirSync('qa-results', { recursive: true });
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
await p.route('**/landing/INTEND-demo.mp4', async (r) => {
  await new Promise((x) => setTimeout(x, 5000));
  await r.continue();
});
await p.goto('http://127.0.0.1:3000', { waitUntil: 'domcontentloaded' });
await p.locator('.film').scrollIntoViewIfNeeded();
await p.waitForTimeout(350);
await p.screenshot({ path: 'qa-results/tiles-early.png' });
await p.waitForTimeout(1600);
await p.screenshot({ path: 'qa-results/tiles-later.png' });
await p.locator('.film-loading').waitFor({ state: 'hidden' });
await p.screenshot({ path: 'qa-results/final-film-ready.png' });
await b.close();
