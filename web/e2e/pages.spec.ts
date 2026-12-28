import { expect, test } from '@playwright/test';

test('findings: changing an assumption changes the scores', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto('/#findings');
  await expect(page).toHaveTitle('Findings | Crash Lab');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('the AI lost to random guessing');
  const halt = page.getByRole('listitem').filter({ hasText: 'Halt only' });
  await expect(halt).toContainText('−42.5');
  await expect(halt).toContainText('−45.9 to −39.2');
  await page.getByLabel('Assumption', { exact: true }).selectOption('Fewer value investors');
  await expect(halt).toContainText('−10.3');
  await page.getByLabel('Assumption', { exact: true }).selectOption('Interference costs double');
  await expect(halt).toContainText('−48.7');
  await expect(halt).not.toContainText(' to −');
  expect(problems).toEqual([]);
});

test('method: names the optimiser, the crowd sizes and the limits', async ({ page }) => {
  await page.goto('/#method');
  const main = page.locator('main');
  for (const text of ['CMA-ES', '1,000 traders', '10,000 traders', 'not investment advice', 'does not predict real markets']) {
    await expect(main).toContainText(text);
  }
  await expect(main).not.toContainText(/neural network|first ever/i);
  // The font licences travel with the fonts.
  for (const name of ['Archivo', 'Martian Mono']) {
    const address = await main.getByRole('link', { name }).getAttribute('href');
    expect(await (await page.request.get(address!)).text()).toContain('SIL Open Font License');
  }
});

test('pages work from the market, with Back, and on a phone', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  await page.goto('/?seed=4&traders=500');
  for (const name of ['Findings', 'Method', 'Leaderboard']) {
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page.locator(`main[data-screen=${name.toLowerCase()}]`)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    const inner = await page.evaluate(() => {
      const box = document.querySelector('main')!.parentElement!;
      return box.scrollWidth - box.clientWidth;
    });
    expect(inner).toBe(0);
  }
  await page.goBack();
  await page.goBack();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Crash it' })).toBeVisible();
  await page.close();
});
