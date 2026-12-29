// The 20 public crash tests, and how to score and explain them.

import { Bench } from '../bench/bench';
import type { CostPart, HaltFear, TrialResult } from '../bench/protocol';
import { AI_RULE, NO_RULE, type Rule } from '../rules/rule';

// In the same order as CrashType in the C++ engine.
export const KINDS = ['Calm day', 'Giant seller', 'Rumour', 'Market makers leave', 'Real bad news'];
const EACH = 4;

// The first 20 seeds of their own block. The experiments never used them.
const FIRST_SEED = 400_000;

export interface Test {
  seed: number;
  kind: number;
}

/** Four of each kind, the same even mix as the experiments. */
export const TESTS: Test[] = Array.from({ length: EACH * KINDS.length }, (_, i) => ({
  seed: FIRST_SEED + i,
  kind: i % KINDS.length,
}));

/** PRD section 6: 0 is no better than no rule, higher is better. */
export function score(withRule: TrialResult[], without: TrialResult[]): number {
  const total = (results: TrialResult[]) => results.reduce((sum, r) => sum + r.cost, 0);
  return 100 * (1 - total(withRule) / total(without));
}

export type Outcome = 'Better' | 'Worse' | 'Same';

export function outcome(withRule: TrialResult, without: TrialResult): Outcome {
  if (withRule.cost < without.cost) return 'Better';
  return withRule.cost > without.cost ? 'Worse' : 'Same';
}

/** How many points of the whole score this one test added or took away. */
export function points(i: number, withRule: TrialResult[], without: TrialResult[]): number {
  return (100 * (without[i].cost - withRule[i].cost)) / without.reduce((sum, r) => sum + r.cost, 0);
}

/** The tests that helped the score most and least. Null if none helped, or none hurt. */
export function bestAndWorst(withRule: TrialResult[], without: TrialResult[]) {
  const order = TESTS.map((_, i) => i).sort((a, b) => points(b, withRule, without) - points(a, withRule, without));
  const best = order[0];
  const worst = order[order.length - 1];
  return {
    best: points(best, withRule, without) > 0 ? best : null,
    worst: points(worst, withRule, without) < 0 ? worst : null,
  };
}

const tooFar = (r: TrialResult) => `${(r.overshootBps / 100).toFixed(1)}%`;

/** Which measure moved the result most, in the direction it went. */
function mainPart(withRule: TrialResult, without: TrialResult): CostPart | null {
  const saved = (part: CostPart) => without.parts[part] - withRule.parts[part];
  const direction = Math.sign(without.cost - withRule.cost);
  if (direction === 0) return null;
  const parts: CostPart[] = ['fall', 'recovery', 'difficulty', 'interference'];
  return parts.reduce((a, b) => (direction * saved(b) > direction * saved(a) ? b : a));
}

/** The same reason in a few words, for the small pictures. */
export function shortReason(withRule: TrialResult, without: TrialResult): string {
  switch (mainPart(withRule, without)) {
    case null:
      return 'Nothing changed';
    case 'fall':
      return `Fell ${tooFar(withRule)} too far, not ${tooFar(without)}`;
    case 'recovery':
      return `${withRule.recoveryTicks} ticks to recover, not ${without.recoveryTicks}`;
    case 'difficulty':
      if (withRule.haltedTicks > 0 && withRule.cost > without.cost) return `No trading for ${withRule.haltedTicks} ticks`;
      return withRule.cost < without.cost ? 'Easier to trade' : 'Harder to trade';
    case 'interference':
      return withRule.haltedTicks > 0 ? `No trading for ${withRule.haltedTicks} ticks` : `${withRule.ordersBlocked} orders blocked`;
  }
}

/** The biggest single reason this test went the way it did. */
export function reason(withRule: TrialResult, without: TrialResult): string {
  const better = withRule.cost < without.cost;
  switch (mainPart(withRule, without)) {
    case null:
      return 'Your rule changed nothing here.';
    case 'fall':
      return `The price fell ${tooFar(withRule)} too far, not ${tooFar(without)}.`;
    case 'recovery':
      return `The price took ${withRule.recoveryTicks} ticks to come right, not ${without.recoveryTicks}.`;
    case 'difficulty':
      if (withRule.haltedTicks > 0 && !better) return `Nobody could trade for ${withRule.haltedTicks} ticks.`;
      return better
        ? 'Buyers and sellers stayed closer together, so trading was easier.'
        : 'Buyers and sellers drifted further apart, so trading was harder.';
    case 'interference':
      return withRule.haltedTicks > 0
        ? `Your rule stopped trading for ${withRule.haltedTicks} ticks.`
        : `Your rule blocked ${withRule.ordersBlocked} orders.`;
  }
}

// Most phones have several processor cores. One is left for the page itself.
const WORKERS = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));

/** Runs the tests, shared between a few workers that each take the next one in
 *  turn. "No rule" and the AI only need to run once. */
export class TrialBook {
  private benches = Array.from({ length: WORKERS }, () => new Bench());
  private withoutRuns = this.start(NO_RULE, 'same');
  private aiRuns: Promise<TrialResult[]> | null = null;
  readonly without = Promise.all(this.withoutRuns);

  /** The AI's tests wait until the visitor's own are in the queue. */
  get ai(): Promise<TrialResult[]> {
    return (this.aiRuns ??= Promise.all(this.start(AI_RULE, 'same')));
  }

  /** onProgress gets the share finished so far, from 0 to 1. */
  run(rule: Rule, fear: HaltFear = 'same', onProgress?: (share: number) => void): Promise<TrialResult[]> {
    const mine = this.start(rule, fear);
    void this.ai.catch(() => {}); // whoever shows the AI's score reports the problem
    const needed = [...this.withoutRuns, ...mine];
    let finished = 0;
    for (const run of needed) {
      run.then(
        () => onProgress?.(++finished / needed.length),
        () => {},
      );
    }
    return Promise.all(mine);
  }

  private start(rule: Rule, fear: HaltFear): Promise<TrialResult>[] {
    return TESTS.map(({ seed, kind }, i) => this.benches[i % WORKERS].trial(seed, kind, fear, rule));
  }
}
