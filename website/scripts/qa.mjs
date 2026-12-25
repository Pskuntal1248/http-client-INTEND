import { chromium } from '@playwright/test';
import fs from 'node:fs';
fs.mkdirSync('qa-results', { recursive: true });
const b = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
const errors = [];
const p = await b.newPage();
p.on('pageerror', (e) => errors.push(String(e)));
for (const width of [390, 1280])
  for (const theme of ['light', 'dark'])
    for (const route of ['/', '/download']) {
      await p.setViewportSize({ width, height: 1000 });
      await p.goto('http://127.0.0.1:3000');
      await p.evaluate((t) => localStorage.setItem('intend-theme', t), theme);
      await p.goto('http://127.0.0.1:3000' + route, { waitUntil: 'networkidle' });
      await p.waitForTimeout(300);
      await p.evaluate(
        () =>
          new Promise((r) => {
            let y = 0;
            const step = () => {
              y += 450;
              window.scrollTo(0, y);
              if (y < document.body.scrollHeight - innerHeight - 10) setTimeout(step, 60);
              else {
                window.scrollTo(0, 0);
                setTimeout(r, 750);
              }
            };
            step();
          }),
      );
      const id = `${width}-${theme}-${route === '/' ? 'home' : 'download'}`;
      await p.screenshot({ path: `qa-results/${id}.png`, fullPage: true });
      const result = await p.evaluate(() => ({
        width: innerWidth,
        scroll: document.documentElement.scrollWidth,
        theme: document.querySelector('.intend-site')?.getAttribute('data-theme'),
        background: getComputedStyle(document.querySelector('.intend-site')).backgroundColor,
        links: [...document.querySelectorAll('a')].map((a) => ({
          text: a.textContent,
          href: a.getAttribute('href'),
        })),
        videos: [...document.querySelectorAll('video')].map((v) => ({
          src: v.currentSrc,
          ready: v.readyState,
          error: v.error?.message,
        })),
      }));
      fs.writeFileSync(`qa-results/${id}.json`, JSON.stringify(result, null, 2));
      if (result.scroll > width) throw Error('Overflow ' + id);
    }
await p.goto('http://127.0.0.1:3000');
await p.setViewportSize({ width: 390, height: 850 });
await p.getByRole('button', { name: 'Toggle menu' }).click();
await p.getByRole('navigation').getByRole('link', { name: 'Download ↗', exact: true }).click();
await p.waitForURL('**/download');
await p.getByRole('button', { name: /Switch to/ }).click();
const selected = await p.locator('.intend-site').getAttribute('data-theme');
await p.reload();
await p.waitForTimeout(200);
if ((await p.locator('.intend-site').getAttribute('data-theme')) !== selected)
  throw Error('Theme did not persist');
await p.goto('http://127.0.0.1:3000/docs');
await p.waitForTimeout(1000);
await p.screenshot({ path: 'qa-results/docs.png', fullPage: true });
fs.writeFileSync(
  'qa-results/results.json',
  JSON.stringify({ errors, themePersisted: true, mobileDownloadNav: true }, null, 2),
);
await b.close();
if (errors.length) throw Error(errors.join('\n'));
