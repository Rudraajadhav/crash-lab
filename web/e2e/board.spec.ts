import { expect, test, type Page } from '@playwright/test';

const API = 'http://leaderboard.test';
const rule = (banFallBps: number) => ({ haltFallBps: 0, window: 50, haltLength: 5, maxHalts: 1, banAlways: false, banFallBps, banLength: 200 });
const entry = (nickname: string, official_score: number | null, banFallBps = 1000) => ({
  nickname,
  rule: rule(banFallBps),
  provisional_score: official_score === null ? null : 20.1,
  official_score,
});
// Made up, and only ever shown inside these tests.
const SCORED = [entry('Asha', 27.4), entry('AI optimiser', 26, 201), entry('Ben', 26, 700), entry('A name of 20 letters', -611.3)];

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
async function answerBoard(page: Page, scored = SCORED, waiting = [entry('Chen', null)]) {
  await page.route(`${API}/rest/**`, (route) =>
    route.fulfill({ headers, json: route.request().url().includes('eq.scored') ? scored : waiting }),
  );
}

async function reachVerdict(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?seed=4&traders=1500');
  await page.getByRole('button', { name: 'Crash it' }).click();
  await page.getByRole('button', { name: 'Set your own rule' }).click();
  await page.getByRole('group', { name: 'Ban short selling' }).getByLabel('After a fall of').fill('17');
  await page.getByRole('button', { name: 'Run 20 crash tests' }).click();
  await page.getByRole('button', { name: 'See the verdict' }).click();
}

test('ranks official scores and lists who is waiting', async ({ page }) => {
  await answerBoard(page);
  await page.goto('/#leaderboard');
  await expect(page).toHaveTitle('Leaderboard | Crash Lab');
  const rows = page.getByRole('list').first().getByRole('listitem');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText('Asha');
  // Equal scores share second place.
  await expect(rows.nth(1).locator('span').first()).toHaveText('2');
  await expect(rows.nth(2).locator('span').first()).toHaveText('2');
  await expect(rows.nth(3)).toContainText('−611.3');
  await expect(page.getByRole('listitem').filter({ hasText: 'Chen' })).toContainText('after a 10% fall');
});

test('joins with a nickname, and the same entry can be corrected', async ({ page }) => {
  test.setTimeout(60_000);
  await answerBoard(page);
  const sent: unknown[] = [];
  await page.route(`${API}/functions/v1/submit`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers });
    sent.push(route.request().postDataJSON());
    return sent.length === 1
      ? route.fulfill({ status: 400, headers, json: { message: 'Choose a different nickname.' } })
      : route.fulfill({ status: 201, headers, json: { message: 'You are in. Your official score is on its way.' } });
  });
  await reachVerdict(page);
  const name = page.getByLabel('Nickname');
  await expect(name).toHaveAttribute('maxlength', '20');
  await name.fill('Admin');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Choose a different nickname.')).toBeVisible();
  await name.fill('Asha');
  await page.getByRole('button', { name: 'Join the leaderboard' }).click();
  await expect(page.getByText('You are in.')).toBeVisible();
  expect(sent[1]).toEqual({ nickname: 'Asha', rule: expect.objectContaining({ banFallBps: 1000 }), score: expect.any(Number), engineVersion: '1' });

  await page.getByRole('link', { name: 'See the leaderboard' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.goBack();
  await expect(page.locator('main[data-screen=verdict]')).toBeVisible();
});

test('if the leaderboard is down, everything else works', async ({ page }) => {
  test.setTimeout(60_000);
  await page.route(`${API}/**`, (route) => route.abort());
  await reachVerdict(page);
  await expect(page.locator('main[data-screen=verdict]')).toContainText('The AI’s rule19.5');
  await page.getByLabel('Nickname').fill('Asha');
  await page.getByRole('button', { name: 'Join the leaderboard' }).click();
  await expect(page.getByText('The leaderboard did not answer. Try again in a minute.')).toBeVisible();

  await page.goto('/#leaderboard');
  await expect(page.getByRole('alert')).toContainText('Everything else on this site still works.');
  await answerBoard(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Asha')).toBeVisible();
});

test('the leaderboard fits a phone and is one click from the market', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  await answerBoard(page);
  await page.goto('/?seed=4&traders=500');
  await page.getByRole('link', { name: 'Leaderboard' }).click();
  await expect(page.getByText('Asha')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.getByRole('link', { name: 'Crash Lab' }).click();
  await expect(page.getByRole('button', { name: 'Crash it' })).toBeVisible();
  await page.close();
});
