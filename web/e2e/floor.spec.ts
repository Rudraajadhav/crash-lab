import { expect, test, type Page } from '@playwright/test';

const act = (page: Page, name: string) => page.locator(`main[data-act=${name}]`);

test('one click crashes the market, and watching again shows exactly the same crash', async ({ page }) => {
  test.setTimeout(90_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));

  await page.goto('/?seed=4');
  await expect(act(page, 'calm')).toBeVisible();
  await page.getByRole('button', { name: 'Crash it' }).click();
  await expect(page.getByText('Half speed')).toBeVisible();
  await expect(page.locator('h1')).toHaveText(/^Down \d+%$/);
  await expect(act(page, 'after')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText('Could you have stopped it?')).toBeVisible();
  const first = await page.locator('main').innerText();
  expect(first).toMatch(/The price fell \d+% in \d+ ticks/);

  await page.getByRole('button', { name: 'Watch it again' }).click();
  await expect(act(page, 'crash')).toBeVisible();
  await expect(act(page, 'after')).toBeVisible({ timeout: 40_000 });
  expect(await page.locator('main').innerText()).toBe(first);

  await page.getByRole('button', { name: 'New market' }).click();
  await expect(act(page, 'calm')).toBeVisible();
  expect(problems).toEqual([]);
});

test('pointing at the crowd counts who waits there', async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: 'reduce' }); // starts paused, so nothing else moves
  await page.goto('/?seed=4&traders=1000');
  await expect(act(page, 'calm')).toBeVisible();
  const picture = page.getByRole('img');
  await page.waitForTimeout(500); // the fonts have arrived and been drawn
  const still = await picture.screenshot();
  await page.mouse.move(900, 400);
  await expect.poll(async () => (await picture.screenshot()).equals(still)).toBe(false);
  await page.mouse.move(100, 200); // off the crowd, so everything goes back
  await expect.poll(async () => (await picture.screenshot()).equals(still)).toBe(true);

  const counter = page.getByRole('spinbutton', { name: /Count the crowd/ });
  await counter.focus();
  await page.keyboard.press('PageUp');
  await expect(counter).toHaveAttribute('aria-valuetext', /^(\d+ sellers? waits?|Nobody waits) near \d+\.\d$/);
  await page.keyboard.press('PageDown');
  await page.keyboard.press('PageDown');
  await expect(counter).toHaveAttribute('aria-valuetext', /^(\d+ buyers? waits?|Nobody waits) near \d+\.\d$/);
  await page.close();
});

test('on a phone, touching the crowd counts who waits there', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await page.goto('/?seed=4');
  await expect(act(page, 'calm')).toBeVisible();
  await expect(page.locator('main')).toContainText('Touch them to count who is waiting');
  const picture = page.getByRole('img');
  await page.waitForTimeout(500);
  const still = await picture.screenshot();
  // A finger held down, which a quick tap would not show.
  const finger = await page.context().newCDPSession(page);
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 280 }] });
  await expect.poll(async () => (await picture.screenshot()).equals(still)).toBe(false);
  await page.screenshot({ path: 'test-results/touch.png' });
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await picture.screenshot()).equals(still)).toBe(true);
  await page.close();
});

test('sound is off until asked for', async ({ page }) => {
  await page.goto('/?seed=4&traders=1000');
  const sound = page.getByRole('button', { name: /Sound/ });
  await expect(sound).toHaveText('Sound: off');
  await sound.click();
  await expect(sound).toHaveText('Sound: on');
  await sound.click();
  await expect(sound).toHaveText('Sound: off');
});

test('works with the keyboard alone', async ({ page }) => {
  await page.goto('/?seed=4&traders=1000');
  await expect(act(page, 'calm')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Crash it' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(act(page, 'crash')).toBeVisible();
});

test('reduced motion: starts paused, no slow motion, no squeezing headline', async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.goto('/?seed=4&traders=1000');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await page.getByRole('button', { name: 'Crash it' }).click();
  await expect(act(page, 'after')).toBeVisible({ timeout: 5_000 }); // straight to the result
  const squeeze = await page.locator('h1').evaluate((h1) => h1.parentElement!.style.getPropertyValue('--squeeze'));
  expect(Number(squeeze)).toBe(0);
  await page.close();
});

test('still works without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const patched = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      if (kind.startsWith('webgl')) return null;
      return (original as (...args: unknown[]) => unknown).call(this, kind, ...rest);
    };
    HTMLCanvasElement.prototype.getContext = patched as typeof original;
  });
  await page.goto('/?seed=4&traders=1000');
  await expect(act(page, 'calm')).toBeVisible();
  await page.waitForTimeout(500);
  // The crowd's canvas has coloured figures on it.
  const painted = await page.locator('main [role=img] > div canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 200) count++;
    return count;
  });
  expect(painted).toBeGreaterThan(5_000);
});

test('fits a 375px phone without sideways scrolling', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  await page.goto('/?seed=4');
  await expect(page.getByText('1,500 simulated traders')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  for (const button of await page.getByRole('button').all()) await expect(button).toBeInViewport({ ratio: 1 });
  await page.close();
});

test('the price never jumps: after the crash it visibly rewinds to the lowest point', async ({ page }) => {
  await page.goto('/?seed=7&traders=1500');
  await page.getByRole('button', { name: 'Crash it' }).click();
  // Write down every headline from the crash to the end.
  const seen = await page.evaluate(
    () =>
      new Promise<{ moved: number; rewinding: boolean }[]>((resolve) => {
        const list: { moved: number; rewinding: boolean }[] = [];
        const look = () => {
          const main = document.querySelector('main')!;
          if (main.dataset.act === 'after') return resolve(list);
          const [, way, size] = main.querySelector('h1')!.innerText.match(/(Down|Up) (\d+)%/) ?? [];
          if (way) list.push({ moved: (way === 'Down' ? -1 : 1) * Number(size), rewinding: main.innerText.includes('Rewinding') });
          requestAnimationFrame(look);
        };
        look();
      }),
  );
  const back = seen.filter((s) => s.rewinding).map((s) => s.moved);
  const lowest = Math.min(...seen.map((s) => s.moved));
  expect(back[0]).toBeGreaterThan(lowest + 5); // this market recovers, so there is a way to go back
  // Most of the way back is shown. A slow computer draws fewer steps, so its last one is further away.
  expect(back[0] - back.at(-1)!).toBeGreaterThan((back[0] - lowest) / 2);
  expect(new Set(back).size).toBeGreaterThan(3); // step by step
  await expect(page.locator('main')).toContainText(/The price fell \d+% in \d+ ticks, then climbed to \d+\.\d\d\./);
});
