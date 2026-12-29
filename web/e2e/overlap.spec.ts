import { expect, test, type Page } from '@playwright/test';

/** Every pair of texts that cover each other, and every text cut off at the side. */
const clashes = (page: Page) =>
  page.evaluate(() => {
    interface Piece {
      text: string;
      block: Element;
      box: DOMRect;
    }
    const pieces: Piece[] = [];
    const problems: string[] = [];
    /** Scrolled out of sight inside a panel of its own. */
    const hidden = (start: Element, y: number) => {
      for (let el: Element | null = start; el && el !== document.body; el = el.parentElement) {
        const area = el.getBoundingClientRect();
        if (getComputedStyle(el).overflowY !== 'visible' && (y < area.top || y > area.bottom)) return true;
      }
      return false;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement!;
      const text = node.textContent!.trim();
      if (!text || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const block = parent.closest('h1, h2, h3, p, li, button, a, td, th, legend, dt, dd, option') ?? parent;
      if (block.tagName === 'OPTION') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) {
        if (box.width < 2 || box.bottom < 0 || box.top > innerHeight) continue;
        if (hidden(parent, box.top + box.height / 2)) continue;
        if (box.left < -1 || box.right > innerWidth + 1) problems.push(`"${text}" is cut off`);
        // Bars that stay put while a page scrolls are meant to cover what passes under them.
        const x = Math.max(0, Math.min(innerWidth - 1, box.left + box.width / 2));
        const y = Math.max(0, Math.min(innerHeight - 1, box.top + box.height / 2));
        let cover = document.elementFromPoint(x, y);
        while (cover && !cover.contains(node) && getComputedStyle(cover).position !== 'sticky') cover = cover.parentElement;
        if (cover && !cover.contains(node)) continue;
        // A line's box is taller than its letters.
        pieces.push({ text, block, box: new DOMRect(box.x, box.y + box.height * 0.2, box.width, box.height * 0.6) });
      }
    }
    for (let i = 0; i < pieces.length; i++) {
      for (let j = i + 1; j < pieces.length; j++) {
        const [a, b] = [pieces[i], pieces[j]];
        if (a.block === b.block) continue;
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (across > 1 && down > 1) problems.push(`"${a.text}" covers "${b.text}"`);
      }
    }
    // Words on the picture are drawn, not text. Nothing else may sit on top of them.
    const picture = document.querySelector('main [role=img]:has(canvas)')?.getBoundingClientRect();
    for (const { text, box } of picture ? pieces : []) {
      const middle = box.top + box.height / 2; // a panel may cut the edge of a line as it scrolls
      if (middle < picture!.bottom && middle > picture!.top) problems.push(`"${text}" is on the picture`);
    }
    return [...new Set(problems)];
  });

const sizes = [[1920, 1080], [1440, 900], [1440, 700], [1280, 600], [1100, 700], [1024, 768], [934, 1176], [760, 600], [601, 757], [375, 667], [320, 568]];

for (const [width, height] of sizes) {
  test(`no words overlap at ${width} by ${height}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const row = { nickname: 'Twenty characters ok', official_score: -621.9, provisional_score: -600.1, rule: { haltFallBps: 700, maxHalts: 2, haltLength: 75, window: 200, banAlways: false, banFallBps: 1000, banLength: 200 } };
    await page.route('http://leaderboard.test/**', (route) => route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, json: [row] }));
    const check = async (screen: string) => expect(await clashes(page), screen).toEqual([]);
    const button = (name: string) => page.getByRole('button', { name });

    await page.goto('/?seed=4&traders=1000');
    await expect(button('Play')).toBeVisible();
    await check('calm');
    await button('Crash it').click();
    await expect(button('Set your own rule')).toBeVisible();
    await check('after the crash');
    await button('Set your own rule').click();
    await expect(page.locator('[data-ready]')).toBeVisible();
    await check('desk');
    await page.getByRole('group', { name: 'Halt trading' }).getByLabel('After a fall of').fill('10');
    await page.getByRole('group', { name: 'Ban short selling' }).getByLabel('After a fall of').fill('17');
    await expect(page.locator('[data-ready]')).toBeVisible();
    await check('desk with a rule');
    await button('Run 20 crash tests').click();
    await expect(button('See the verdict')).toBeVisible({ timeout: 30_000 }); // slow computers need longer
    await check('20 crash tests');
    await button('See the verdict').click();
    await expect(page.locator('dl')).toBeVisible({ timeout: 30_000 });
    await check('verdict');
    for (const name of ['findings', 'method', 'leaderboard']) {
      await page.goto(`/#${name}`);
      await page.reload();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForTimeout(300);
      if (name === 'method') {
        // Crash two different crowds, so both results are on the page too.
        for (const trend of [25, 50]) {
          await page.getByRole('slider').fill(String(trend / 5));
          await button('Crash it').click();
          await expect(page.locator('main')).toContainText(`With ${trend}% trend followers`);
        }
      }
      // Look at the whole page, one window at a time.
      const scroller = page.locator('main').locator('..');
      const length = await scroller.evaluate((el) => el.scrollHeight);
      for (let top = 0; top < length; top += height - 80) {
        await scroller.evaluate((el, to) => el.scrollTo(0, to), top);
        await check(`${name} at ${top}`);
      }
    }
    await page.close();
  });
}

test('no words overlap while the price is falling', async ({ browser }) => {
  test.setTimeout(150_000);
  for (const [width, height] of [[1440, 900], [1024, 768], [720, 900], [375, 667]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto('/?seed=4&traders=1000');
    await page.getByRole('button', { name: 'Crash it' }).click();
    const done = page.getByRole('button', { name: 'Set your own rule' });
    while (!(await done.isVisible())) {
      expect(await clashes(page), `${width} by ${height}`).toEqual([]);
      await page.waitForTimeout(150);
    }
    await page.close();
  }
});

test('no words overlap at any width from 320 to 2000', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 }, reducedMotion: 'reduce' });
  const sweep = async (screen: string) => {
    for (let width = 320; width <= 2000; width += 20) {
      await page.setViewportSize({ width, height: 800 });
      expect(await clashes(page), `${screen} at ${width}`).toEqual([]);
    }
  };
  await page.goto('/?seed=4&traders=1000');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await sweep('calm');
  await page.getByRole('button', { name: 'Crash it' }).click();
  await expect(page.getByRole('button', { name: 'Set your own rule' })).toBeVisible();
  await sweep('after the crash');
  await page.getByRole('button', { name: 'Set your own rule' }).click();
  await expect(page.locator('[data-ready]')).toBeVisible();
  await sweep('desk');
  await page.getByRole('group', { name: 'Ban short selling' }).getByLabel('After a fall of').fill('17');
  await page.getByRole('button', { name: 'Run 20 crash tests' }).click();
  await expect(page.getByRole('button', { name: 'See the verdict' })).toBeVisible({ timeout: 30_000 });
  await sweep('20 crash tests');
  await page.getByRole('button', { name: 'See the verdict' }).click();
  await expect(page.locator('dl')).toBeVisible({ timeout: 30_000 });
  await sweep('verdict');
  for (const name of ['findings', 'method', 'leaderboard']) {
    await page.goto(`/#${name}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await sweep(name);
  }
  await page.close();
});
