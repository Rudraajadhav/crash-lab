import { expect, it } from 'vitest';
import { calmView, crashView, follow, heightOf, roundStep } from './camera';

it('puts higher prices higher up', () => {
  const view = calmView(10_000);
  expect(heightOf(10_100, view, 800)).toBeLessThan(heightOf(10_000, view, 800));
  expect(heightOf(view.top, view, 800)).toBe(0);
  expect(heightOf(view.bottom, view, 800)).toBe(800);
});

it('keeps the whole fall in the picture', () => {
  for (const low of [9_900, 9_000, 6_000, 4_000]) {
    const view = crashView(10_000, low);
    expect(heightOf(10_000, view, 800)).toBeGreaterThan(100);
    expect(heightOf(low, view, 800)).toBeLessThan(700);
  }
});

it('follows at the same speed whatever the frame rate', () => {
  const once = follow(0, 100, 0.5, 0.1);
  const twice = follow(follow(0, 100, 0.5, 0.05), 100, 0.5, 0.05);
  expect(once).toBeCloseTo(twice);
});

it('picks round steps', () => {
  expect(roundStep({ top: 10_400, bottom: 9_600 }, 800, 10)).toBe(10);
  expect(roundStep({ top: 10_400, bottom: 9_600 }, 800, 60)).toBe(100);
});
