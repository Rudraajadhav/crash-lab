// Runs crashes on the C++ engine. No messages here, so tests can use it too.

import type { BrowserMarket, Engine, Rule } from '../engine/crashlab.js';
import { CRASH_TICKS } from '../market/crash';
import type { Frame } from '../market/protocol';
import type { HaltFear, LastCrash, Rehearsal, TrialResult } from './protocol';

// The landing crash is bigger than the one in our experiments (60% of the
// crowd's shares over 100 ticks, not 20% over 40), because a crowd of 10,000
// absorbs a small sale. See docs/ASSUMPTIONS.md.
export const GIANT_SHARES_PCT = 60;
export const GIANT_SELL_TICKS = 100;

const LEAD = 40; // calm ticks shown before the crash
const LONGEST = 1_900;

/** Everyone's place right now. slice() copies the data out of WebAssembly. */
export function readFrame(m: BrowserMarket): Frame {
  m.look();
  return {
    tick: m.tick() - 1, // the engine counts finished ticks
    price: m.price(),
    panicking: m.panickingCount(),
    buyersNear: m.buyersNear(),
    waiting: m.waiting().slice(),
    prices: m.prices().slice(),
    sellers: m.sellers(),
    fear: m.panicking().slice(),
  };
}

/** The same crash, with the rule switched on from the first tick. Time in a
 *  halt does not count, so a rule cannot look good by running down the clock. */
export function rehearse({ BrowserMarket }: Engine, crash: LastCrash, rule: Rule): Rehearsal {
  const market = new BrowserMarket(crash.seed, crash.traders, GIANT_SHARES_PCT, GIANT_SELL_TICKS, crash.crashTick, rule);
  const from = Math.max(0, crash.crashTick - LEAD);
  const prices: number[] = [];
  const halted: number[] = [];
  const banned: number[] = [];
  let startPrice = 0;
  let low: Frame | null = null;
  let trading = 0;
  let halts = 0;
  for (let tick = 0; tick < crash.crashTick + LONGEST && trading < CRASH_TICKS; tick++) {
    market.step();
    const isHalted = market.halted();
    if (tick === crash.crashTick - 1) startPrice = market.price();
    if (tick >= from) {
      if (isHalted && !halted.at(-1)) halts++;
      prices.push(market.price());
      halted.push(isHalted ? 1 : 0);
      banned.push(market.banActive() ? 1 : 0);
    }
    if (tick >= crash.crashTick) {
      if (!isHalted) trading++;
      if (!low || market.price() < low.price) low = readFrame(market);
    }
  }
  const figures = market.figures();
  market.delete();
  return {
    from,
    prices: Int32Array.from(prices),
    halted: Uint8Array.from(halted),
    banned: Uint8Array.from(banned),
    startPrice,
    low: low!,
    fallPct: (1 - low!.price / startPrice) * 100,
    halts,
    haltedTicks: halted.reduce((sum, h) => sum + h, 0),
    figures,
  };
}

const FEARS: HaltFear[] = ['fades', 'same', 'grows']; // the order in the C++ enum

export function runTrial({ Trial }: Engine, seed: number, kind: number, fear: HaltFear, rule: Rule): TrialResult {
  const trial = new Trial(seed, kind, FEARS.indexOf(fear), rule);
  const result: TrialResult = {
    from: 0,
    prices: trial.prices().slice(),
    fair: trial.fair().slice(),
    halted: trial.halted().slice(),
    banned: trial.banned().slice(),
    overshootBps: trial.overshootBps(),
    recoveryTicks: trial.recoveryTicks(),
    haltedTicks: trial.haltedTicks(),
    ordersBlocked: trial.ordersBlocked(),
    cost: trial.cost(),
    parts: {
      fall: trial.fallCost(),
      recovery: trial.recoveryCost(),
      difficulty: trial.difficultyCost(),
      interference: trial.interferenceCost(),
    },
  };
  trial.delete();
  return result;
}
