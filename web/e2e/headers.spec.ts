import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('nothing the site does is blocked by its own security header', async ({ page }) => {
  test.setTimeout(60_000);
  const problems: string[] = [];
  page.on('console', (message) => {
    if (!['error', 'warning'].includes(message.type())) return;
    if (message.text().includes('GL Driver Message')) return; // a speed tip from the graphics driver, not a problem
    problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await page.route('http://leaderboard.test/**', (route) =>
    route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, json: [] }),
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const response = await page.goto('/?seed=4&traders=1500');
  expect(response!.headers()['content-security-policy']).toContain("default-src 'none'");

  await page.getByRole('button', { name: 'Crash it' }).click();
  await page.getByRole('button', { name: 'Set your own rule' }).click();
  await page.getByRole('group', { name: 'Ban short selling' }).getByLabel('After a fall of').fill('17');
  await page.getByRole('button', { name: 'Run 20 crash tests' }).click();
  await page.getByRole('button', { name: 'See the verdict' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Share image' }).click();
  await download;
  for (const name of ['findings', 'method', 'leaderboard']) {
    await page.goto(`/#${name}`);
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForTimeout(500);
  }
  expect(problems).toEqual([]);
});

test('the security header allows the leaderboard the site is built with', () => {
  const address = readFileSync('.env.production', 'utf8').match(/^VITE_SUPABASE_URL=(.+)$/m)![1];
  expect(readFileSync('vercel.json', 'utf8')).toContain(`connect-src 'self' ${address};`);
});

test('without JavaScript the page says what it needs', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto('/');
  await expect(page.locator('noscript p')).toBeInViewport();
  await page.close();
});

test('search engines find the site map', async ({ request }) => {
  expect(await (await request.get('/robots.txt')).text()).toContain('/sitemap.xml');
  expect(await (await request.get('/sitemap.xml')).text()).toContain('<loc>https://crash-lab-mocha.vercel.app/</loc>');
});
