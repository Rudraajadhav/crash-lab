import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AI_RULE, AI_TEST_SCORE, CONTROLS, inWords, NO_RULE, type Control } from './rule';

const all = Object.entries(CONTROLS) as [string, Control][];

describe('the six controls', () => {
  it.each(all)('%s: every position can be set and read back', (_, control) => {
    for (let position = 0; position <= control.steps; position++) {
      expect(control.read(control.write(NO_RULE, position))).toBe(position);
    }
  });

  it('cover exactly the ranges in the PRD', () => {
    const ends = (c: Control) => [c.show(c.write(NO_RULE, 0)), c.show(c.write(NO_RULE, c.steps))];
    expect(ends(CONTROLS.window)).toEqual(['5 ticks', '200 ticks']);
    expect(ends(CONTROLS.haltLength)).toEqual(['5 ticks', '300 ticks']);
    expect(ends(CONTROLS.maxHalts)).toEqual(['1', '5']);
    expect(ends(CONTROLS.banLength)).toEqual(['20 ticks', '1000 ticks']);
    expect(ends(CONTROLS.haltFall)).toEqual(['2%', 'Off']);
    expect(ends(CONTROLS.banFall)).toEqual(['Always', 'Off']);
    expect(CONTROLS.haltFall.show(CONTROLS.haltFall.write(NO_RULE, CONTROLS.haltFall.steps - 1))).toBe('25%');
    expect(CONTROLS.banFall.show(CONTROLS.banFall.write(NO_RULE, 1))).toBe('2%');
  });
});

it('says rules in plain words', () => {
  expect(inWords(NO_RULE)).toBe('No rule.');
  expect(inWords({ ...NO_RULE, haltFallBps: 750, maxHalts: 2, banAlways: true })).toBe(
    'Stop trading for 50 ticks after a 7.5% fall within 50 ticks, up to 2 times. Never allow short selling.',
  );
  expect(inWords(AI_RULE)).toBe('Ban short selling for 274 ticks after a 2% fall within 51 ticks.');
});

it("the AI's rule and score are the ones the experiment published", () => {
  const file = new URL('../../../research/results.json', import.meta.url);
  const published = JSON.parse(readFileSync(file, 'utf8')).fear.SAME.rules['AI optimiser'];
  expect(published.rule).toMatchObject({
    ban_fall_bps: AI_RULE.banFallBps,
    window: AI_RULE.window,
    ban_length: AI_RULE.banLength,
  });
  expect(published.rule.halt_fall_bps).toBeUndefined();
  expect(AI_TEST_SCORE).toBeCloseTo(published.score, 1);
});
