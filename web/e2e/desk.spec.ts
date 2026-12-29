import { expect, test, type Page } from '@playwright/test';

const screen = (page: Page, name: string) => page.locator(`main[data-screen=${name}]`);

/** Reduced motion skips straight to the end of the crash. */
async function openDesk(page: Page, address = '/?seed=4&traders=1500') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(address);
  await page.getByRole('button', { name: 'Crash it' }).click();
  await page.getByRole('button', { name: 'Set your own rule' }).click();
  await expect(page.locator('main[data-screen=desk][data-ready]')).toBeVisible();
}

const ruler = (page: Page, group: string, name: string) => page.getByRole('group', { name: group }).getByLabel(name);

async function set(page: Page, group: string, name: string, position: number) {
  await ruler(page, group, name).fill(String(position));
}

test('set a rule, run 20 crashes, see a score', async ({ page }) => {
  test.setTimeout(60_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await openDesk(page);

  // Nothing to test until there is a rule.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^It fell \d+%\. Now stop it\.$/);
  await expect(page.getByRole('button', { name: 'Run 20 crash tests' })).toBeDisabled();

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await set(page, 'Ban short selling', 'After a fall of', 17); // 10%
  await expect(ruler(page, 'Ban short selling', 'After a fall of')).toHaveAttribute('aria-valuetext', '10%');
  await expect(page.getByText('The short-selling ban switched on.')).toBeVisible();

  await page.getByRole('button', { name: 'Run 20 crash tests' }).click();
  await expect(screen(page, 'tests')).toContainText(/Running the tests \d+%/); // never a blank wait
  await expect(screen(page, 'tests').locator('canvas')).toHaveCount(20);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Better in \d+, worse in \d+\.$/, { timeout: 30_000 });
  await page.getByRole('button', { name: 'See the verdict' }).click();

  await expect(screen(page, 'verdict')).toContainText('The AI’s rule19.5');
  await expect(screen(page, 'verdict').locator('dd').first()).toHaveText(/^−?\d+\.\d$/);
  await expect(page.getByRole('heading', { name: /^Best:/ })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Share image' }).click();
  expect((await download).suggestedFilename()).toBe('crash-lab.png');

  // The rule is still there when you go back to change it.
  await page.getByRole('button', { name: 'Change the rule' }).click();
  await expect(ruler(page, 'Ban short selling', 'After a fall of')).toHaveValue('17');
  expect(problems).toEqual([]);
});

test('halts report all three fear assumptions', async ({ page }) => {
  await openDesk(page);
  await set(page, 'Halt trading', 'After a fall of', 10); // 7%
  await expect(page.getByText(/^Trading stopped/)).toBeVisible();
  await page.getByRole('button', { name: 'Run 20 crash tests' }).click();
  await page.getByRole('button', { name: 'See the verdict' }).click();
  await expect(page.getByText(/If fear faded, your rule would score −?\d+\.\d\. If it grew, −?\d+\.\d\./)).toBeVisible({ timeout: 20_000 });
});

test('the whole journey works with the keyboard alone, and Back goes back', async ({ page }) => {
  await openDesk(page);
  await page.keyboard.press('Tab');
  await expect(ruler(page, 'Halt trading', 'After a fall of')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(ruler(page, 'Halt trading', 'After a fall of')).toHaveAttribute('aria-valuetext', '25%');
  await page.keyboard.press('Home');
  await expect(ruler(page, 'Halt trading', 'After a fall of')).toHaveAttribute('aria-valuetext', '2%');
  await page.getByRole('button', { name: 'Run 20 crash tests' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'See the verdict' }).focus();
  await page.keyboard.press('Enter');
  await expect(screen(page, 'verdict')).toBeVisible();
  await page.goBack();
  await expect(screen(page, 'tests')).toBeVisible();
  await page.goBack();
  await expect(screen(page, 'desk')).toBeVisible();
});

test('every screen fits a 375px phone', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await openDesk(page, '/?seed=4');
  await fits();
  await set(page, 'Ban short selling', 'After a fall of', 17);
  const run = page.getByRole('button', { name: 'Run 20 crash tests' });
  await expect(run).toBeInViewport({ ratio: 1 });
  await run.click();
  await expect(page.getByRole('button', { name: 'See the verdict' })).toBeInViewport({ ratio: 1, timeout: 30_000 });
  for (const canvas of await page.locator('canvas').all()) await expect(canvas).toBeInViewport({ ratio: 1 });
  await fits();
  await page.getByRole('button', { name: 'See the verdict' }).click();
  await expect(screen(page, 'verdict').locator('dl')).toBeVisible();
  await fits();
  await page.close();
});

test('a score always stays with the rule that earned it', async ({ page }) => {
  await openDesk(page);
  await set(page, 'Ban short selling', 'After a fall of', 17); // 10%
  await page.getByRole('button', { name: 'Run 20 crash tests' }).click();
  await page.getByRole('button', { name: 'See the verdict' }).click();
  const verdict = screen(page, 'verdict');
  await expect(verdict).toContainText('after a 10% fall');
  const mine = await verdict.locator('dd').first().textContent();

  await page.getByRole('button', { name: 'Change the rule' }).click();
  await set(page, 'Ban short selling', 'After a fall of', 37); // 20%
  await page.goBack();
  await expect(verdict.locator('dd').first()).toHaveText(mine!);
  await expect(verdict).toContainText('after a 10% fall');
});

test('each new screen moves focus to its heading and names the tab', async ({ page }) => {
  await openDesk(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page).toHaveTitle('Set your rule | Crash Lab');
});
