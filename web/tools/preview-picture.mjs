// Makes public/preview.png, the picture shown when someone shares the link.
// It is a real crash from the site (seed 21), with only the words below it changed.
// The crash differs a little each time, because it depends on the moment of the click.
// To make it again: `npm run dev` in one terminal, `node tools/preview-picture.mjs` in another.
import { chromium } from '@playwright/test';

const site = process.argv[2] ?? 'http://localhost:5173';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  // 800 x 420 drawn at 1.5 times the size is 1200 x 630, with bigger labels.
  const page = await browser.newPage({ viewport: { width: 800, height: 420 }, deviceScaleFactor: 1.5 });
  await page.goto(`${site}/?seed=21&traders=10000`);
  await page.getByRole('button', { name: 'Crash it' }).click();
  await page.locator('main[data-act=after]').waitFor({ timeout: 60_000 });
  await page.evaluate(() => {
    const [, words, name] = document.querySelector('main').children;
    name.style.display = 'none';
    words.style.cssText = 'display: block; min-height: 0; padding: 16px 28px 18px';
    words.innerHTML = `
      <p style="font-size: 50px; font-weight: 800; font-stretch: 72%; line-height: 1; letter-spacing: -0.01em">Can you stop the crash?</p>
      <p style="margin-top: 8px; font-size: 19px"><strong>Crash Lab</strong> &nbsp;A simulated stock market, live in your browser.</p>`;
  });
  await page.waitForTimeout(5000); // let the market redraw at its new size
  await page.screenshot({ path: new URL('../public/preview.png', import.meta.url).pathname });
} finally {
  await browser.close();
}
