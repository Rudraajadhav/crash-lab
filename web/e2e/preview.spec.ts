import { expect, test } from '@playwright/test';

test('a shared link has a title, a description and a picture of the promised size', async ({ page }) => {
  await page.goto('/');
  const tag = (name: string) => page.locator(`meta[property="og:${name}"]`).getAttribute('content');
  expect(await tag('title')).toBeTruthy();
  expect(await tag('description')).toBeTruthy();

  const address = new URL((await tag('image'))!);
  expect(address.protocol).toBe('https:');
  expect(address.origin).toBe(new URL((await tag('url'))!).origin);

  // The same file, from this build instead of the live site.
  const file = await page.request.get(address.pathname);
  expect(file.headers()['content-type']).toBe('image/png');
  const picture = await file.body();
  expect(picture.length).toBeLessThan(300_000); // small enough for chat apps
  // A PNG file stores its width and height at bytes 16 and 20.
  expect(String(picture.readUInt32BE(16))).toBe(await tag('image:width'));
  expect(String(picture.readUInt32BE(20))).toBe(await tag('image:height'));
});
