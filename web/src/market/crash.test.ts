import { describe as group, expect, it } from 'vitest';
import { describe, headline, isOver, tellStory, type TickSummary } from './crash';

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
    expect(describe(story)).toContain('without a wider panic');
    expect(headline(story)).toBe('The price fell. The buyers held.');
  });

  it('has nothing to tell before the crash starts', () => {
    expect(tellStory(series(calm), 5, 1000)).toBeNull();
  });
});

group('isOver', () => {
  const story = tellStory(series([...calm, [70, 0, 0], [90, 0, 0]]), 5, 1000)!;
  it('waits for the giant to finish, then for the price to stop falling', () => {
    expect(isOver(story, 60)).toBe(false);
    expect(isOver(story, 130)).toBe(true);
    expect(isOver({ ...story, lowTick: 125 }, 130)).toBe(false);
  });
});
