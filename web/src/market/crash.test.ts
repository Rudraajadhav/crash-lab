import { describe as group, expect, it } from 'vitest';
import { CRASH_TICKS, describe, headline, isOver, tellStory, type TickSummary } from './crash';

// price, panicking, buyersNear for each tick from 0
const series = (rows: [number, number, number][]): TickSummary[] =>
  rows.map(([price, panicking, buyersNear], tick) => ({ tick, price, panicking, buyersNear }));

const calm: [number, number, number][] = Array.from({ length: 5 }, () => [100, 0, 1000]);

group('tellStory', () => {
  it('finds the fall and the three moments', () => {
    const story = tellStory(
      series([...calm, [95, 0, 900], [90, 0, 240], [80, 30, 100], [70, 50, 0], [86, 10, 300]]),
      5,
      1000,
    )!;
    expect(story.startPrice).toBe(100);
    expect(story.startTick).toBe(5);
    expect(story.floorTick).toBe(6);
    expect(story.panicTick).toBe(7);
    expect(story.lowTick).toBe(8);
    expect(story.fallPct).toBeCloseTo(30);
    expect(story.peakPanicking).toBe(50);
  });

  it('never claims a moment that did not happen', () => {
    const story = tellStory(series([...calm, [98, 0, 900], [97, 5, 800]]), 5, 1000)!;
    expect(story.panicTick).toBeNull();
    expect(story.floorTick).toBeNull();
    expect(describe(story, 97)).toContain('without a wider panic');
    expect(describe(story, 97)).toContain('The price fell 3% in 1 ticks.');
    expect(headline(story)).toBe('The price fell. The buyers held.');
  });

  it('says where the price ended if it recovered', () => {
    const story = tellStory(series([...calm, [70, 0, 0], [102, 0, 0]]).map((t) => ({ ...t, price: t.price * 100 })), 5, 1000)!;
    expect(describe(story, 10_250)).toContain('The price fell 30% in 0 ticks, then climbed to 102.50.');
  });

  it('has nothing to tell before the crash starts', () => {
    expect(tellStory(series(calm), 5, 1000)).toBeNull();
  });
});

group('isOver', () => {
  const story = tellStory(series([...calm, [70, 0, 0], [90, 0, 0]]), 5, 1000)!;
  it('watches every crash for the same number of ticks', () => {
    expect(isOver(story, 5 + CRASH_TICKS - 2)).toBe(false);
    expect(isOver(story, 5 + CRASH_TICKS - 1)).toBe(true);
  });
});
