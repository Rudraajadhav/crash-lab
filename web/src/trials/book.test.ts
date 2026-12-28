import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { TrialResult } from '../bench/protocol';
import { rehearse, runTrial } from '../bench/run';
import createEngine, { type Engine } from '../engine/crashlab.js';
import { tellStory, type TickSummary } from '../market/crash';
import { AI_RULE, NO_RULE, type Rule } from '../rules/rule';
import { bestAndWorst, outcome, points, reason, score, shortReason, TESTS } from './book';

vi.mock('../bench/bench', () => ({ Bench: class {} })); // no workers in these tests

let engine: Engine;
let without: TrialResult[];
const HALT: Rule = { ...NO_RULE, haltFallBps: 700, window: 200, haltLength: 77, maxHalts: 2 };
const run = (rule: Rule, fear: 'fades' | 'same' | 'grows' = 'same') =>
  TESTS.map(({ seed, kind }) => runTrial(engine, seed, kind, fear, rule));

beforeAll(async () => {
  engine = await createEngine();
  without = run(NO_RULE);
});

describe('the browser scores rules exactly as the experiments do', () => {
  // Expected numbers came from research/evaluate.py, using the native engine.
  it('the AI and a halt, on the 20 public tests', () => {
    expect(score(run(AI_RULE), without)).toBeCloseTo(19.465363937464208, 10);
    expect(score(run(HALT), without)).toBeCloseTo(-49.11075940377854, 10);
  });

  it('under the other two fear assumptions', () => {
    expect(score(run(HALT, 'fades'), without)).toBeCloseTo(-50.574055116079954, 10);
    expect(score(run(HALT, 'grows'), without)).toBeCloseTo(-55.13037435220984, 10);
  });

  it('with the same trades', () => {
    const trial = new engine.Trial(400_002, 2, 1, NO_RULE);
    expect(trial.tradeHash()).toBe('12335148631995053965');
  });
});

it('no rule scores exactly 0, and the reasons add up to the cost', () => {
  expect(score(without, without)).toBe(0);
  const { cost, parts } = run(HALT)[1];
  expect(parts.fall + parts.recovery + parts.difficulty + parts.interference).toBeCloseTo(cost, 12);
});

it('the points of the 20 tests add up to the score', () => {
  const halted = run(HALT);
  const sum = TESTS.reduce((total, _, i) => total + points(i, halted, without), 0);
  expect(sum).toBeCloseTo(score(halted, without), 10);
});

it('finds no best or worst test when nothing changed', () => {
  expect(bestAndWorst(without, without)).toEqual({ best: null, worst: null });
  expect(outcome(without[0], without[0])).toBe('Same');
  expect(reason(without[0], without[0])).toBe('Your rule changed nothing here.');
});

it('gives the biggest reason, and never one that points the other way', () => {
  const base = { ...without[1], cost: 1, parts: { fall: 0.5, recovery: 0.2, difficulty: 0.3, interference: 0 } };
  const halted = { ...base, cost: 1.4, overshootBps: 100, haltedTicks: 90, parts: { fall: 0.1, recovery: 0.2, difficulty: 1.0, interference: 0.1 } };
  expect(reason(halted, base)).toBe('Nobody could trade for 90 ticks.');
  // It fell less far, but that is not why it was worse.
  expect(shortReason(halted, base)).toBe('No trading for 90 ticks');
  expect(reason({ ...base, cost: 0.6, overshootBps: 100, parts: { ...base.parts, fall: 0.1 } }, base)).toMatch(/^The price fell 1\.0% too far/);
});

describe('the rehearsal', () => {
  it('with no rule, repeats the crash the visitor saw', () => {
    for (const seed of [4, 5, 6, 7, 8]) {
      const crash = { seed, traders: 1500, crashTick: 300 };
      const again = rehearse(engine, crash, NO_RULE);
      const ticks: TickSummary[] = [...again.prices].map((price, i) => ({ tick: again.from + i, price, panicking: 0, buyersNear: 1 }));
      const story = tellStory(ticks, 300, 1500)!;
      expect(again.low.tick).toBe(story.lowTick);
      expect(again.fallPct).toBeCloseTo(story.fallPct, 10);
      expect(again.haltedTicks).toBe(0);
    }
  });

  it('freezes the price during a halt, and counts halts correctly', () => {
    const run = rehearse(engine, { seed: 4, traders: 1500, crashTick: 300 }, { ...HALT, haltLength: 30 });
    expect(run.halts).toBe(2);
    expect(run.haltedTicks).toBeGreaterThanOrEqual(58);
    for (let i = 1; i < run.prices.length; i++) {
      if (run.halted[i] && run.halted[i - 1]) expect(run.prices[i]).toBe(run.prices[i - 1]);
    }
  });
});
