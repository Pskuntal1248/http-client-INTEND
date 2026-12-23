import { chromium } from 'playwright-core';
import fs from 'node:fs';
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto(JSON.parse(fs.readFileSync('/tmp/intend-g7-status3.json')).previewUrl);
const frame = await (async () => {
  await p.frameLocator('iframe').locator('.intend-site').waitFor();
  return p.frames().find((f) => f.url().includes('instinctusercontent'));
})();
const dir = '/downloads/intend-g7-verified';
fs.mkdirSync(dir, { recursive: true });
for (const width of [1280, 390, 320]) {
  await p.setViewportSize({ width, height: 900 });
  for (const theme of ['light', 'dark']) {
    if ((await frame.locator('.intend-site').getAttribute('data-theme')) !== theme)
      await frame.getByRole('button', { name: `Switch to ${theme} theme` }).click();
    await frame.locator('#top').evaluate((e) => e.scrollIntoView());
    await p.screenshot({ path: `${dir}/${width}-${theme}-hero.png` });
    for (const id of ['inside', 'local', 'status']) {
      await frame.locator('#' + id).evaluate((e) => e.scrollIntoView());
      await p.screenshot({ path: `${dir}/${width}-${theme}-${id}.png` });
    }
    const dims = await frame.evaluate(() => ({
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    if (dims.scroll > dims.width)
      throw Error('Horizontal overflow ' + JSON.stringify({ width, theme, dims }));
  }
}
await frame.getByRole('tab', { name: '01 Inspect the response ↗' }).click();
await frame.getByRole('tab', { name: '01 Inspect the response ↗' }).focus();
await p.keyboard.press('ArrowRight');
if (
  (await frame
    .getByRole('tab', { name: '02 Organize the next call ↗' })
    .getAttribute('aria-selected')) !== 'true'
)
  throw Error('Arrow tab failed');
await p.keyboard.press('Home');
if (
  (await frame
    .getByRole('tab', { name: '01 Inspect the response ↗' })
    .getAttribute('aria-selected')) !== 'true'
)
  throw Error('Home tab failed');
console.log('env controls', await frame.locator('.env-picker').innerText());
await frame.locator('.env-picker button').nth(1).click();
await frame.getByLabel('Example project name').fill('proof');
if (
  !(await frame.locator('.resolved-request').innerText()).includes(
    'https://api.example.test/projects/proof',
  )
)
  throw Error('Environment resolution failed');
await frame.getByRole('button', { name: 'What does this preview prove? +', exact: true }).click();
await frame.locator('#development-notes').waitFor();
await p.emulateMedia({ reducedMotion: 'reduce' });
await p.reload();
await p.frameLocator('iframe').locator('.intend-site').waitFor();
const f = p.frames().find((f) => f.url().includes('instinctusercontent'));
await f.locator('#local').evaluate((e) => e.scrollIntoView());
await f.getByRole('button', { name: 'Play example ▶', exact: true }).waitFor();
if (!(await f.getByRole('button', { name: 'Play example ▶', exact: true }).isDisabled()))
  throw Error('Reduced motion autoplay control not disabled');
if (errors.length) throw Error(errors.join('\n'));
fs.writeFileSync(
  `${dir}/results.json`,
  JSON.stringify({
    widths: [1280, 390, 320],
    themes: ['light', 'dark'],
    keyboard: true,
    environment: true,
    disclosure: true,
    reducedMotion: true,
    errors,
  }),
);
await b.close();
