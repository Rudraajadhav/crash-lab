import { expect, test } from '@playwright/test';

test('the traders by type: crash it, change the crowd, and compare', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto('/#method');
  const main = page.locator('main');
  const crash = page.getByRole('button', { name: 'Crash it' });
  const slider = page.getByRole('slider', { name: 'Trend followers' });
  await expect(crash).toBeEnabled();
  await expect(slider).toHaveAttribute('aria-valuetext', '25%');
  await expect(main).toContainText('Trend followers, 250');

  await page.getByRole('button', { name: 'Pause' }).click();
  const price = page.locator('[data-price-now]');
  const paused = await price.textContent();
  await page.waitForTimeout(400);
  expect(await price.textContent()).toBe(paused);

  await crash.click(); // also starts it moving again
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(async () => Number(await page.locator('[data-panicking]').nth(0).textContent())).toBeGreaterThan(0);
  await expect(main).toContainText('With 25% trend followers, the price fell 16%.', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible(); // stops where the measurement stops

  await slider.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  await expect(main).toContainText('Trend followers, 0');
  await expect(main).toContainText('Noise traders, 700');
  await crash.click();
  await expect(main).toContainText('With 0% trend followers, the price fell 5%.', { timeout: 15_000 });
  await expect(main).toContainText('With 25% trend followers, the price fell 16%.');

  // Changing the crowd in the middle of a crash calls that crash off.
  await crash.click();
  await slider.fill('10');
  await expect(crash).toBeEnabled();
  await expect(main).toContainText('Trend followers, 500');
  expect(problems).toEqual([]);
});

test('the traders by type: no movement for people who asked for less', async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.goto('/#method');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  await page.getByRole('button', { name: 'Crash it' }).click();
  await expect(page.locator('main')).toContainText('With 25% trend followers, the price fell 16%.');
  await expect(page.locator('[data-price-now]')).toHaveText(/^8\d\.\d\d$/); // stopped at the lowest price
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await page.close();
});

test('the traders by type: the buttons never paint over the words above them', async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await page.goto('/#method');
  await expect(page.getByRole('button', { name: 'Crash it' })).toBeEnabled();
  const words = page.locator('section[data-crowd] p').first();
  const buttons = page.locator('section[data-crowd] div:has(> button)');
  for (let width = 320; width <= 1440; width += 40) {
    await page.setViewportSize({ width, height: 900 });
    await words.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    // The words must look the same with and without the buttons there.
    const seen = await words.screenshot();
    await buttons.evaluate((el) => (el.style.visibility = 'hidden'));
    const uncovered = await words.screenshot();
    await buttons.evaluate((el) => (el.style.visibility = ''));
    expect(seen.equals(uncovered), `covered at ${width}px wide`).toBe(true);
  }
  await page.close();
});
