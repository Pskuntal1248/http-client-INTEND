import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

const base = new URL(process.env.SITE_URL || 'http://127.0.0.1:3000');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const sitemap = await page.request.get(new URL('/sitemap.xml', base).href);
  assert.ok(sitemap.ok());
  const routes = Array.from((await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g),
    match => new URL(match[1]).pathname);
  assert.ok(routes.length > 0);
  for (const route of routes) {
    const response = await page.goto(new URL(route, base).href);
    assert.ok(response.ok(), route + ' ' + response.status());
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 840 });
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (overflow > 1) errors.push(route + ' overflows at ' + width + ' by ' + overflow);
    }
    console.log(route, response.status());
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
