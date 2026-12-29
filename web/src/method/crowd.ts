// The five kinds of trader, and what more trend followers do to a crash.

import type { Engine } from '../engine/crashlab.js';
import { CRASH_TICKS } from '../market/crash';
import type { Control } from '../rules/rule';

// The mix used in the experiments. A test checks it against the engine.
export const CROWD = [
  { name: 'Noise traders', share: 45, does: 'Buy and sell at random, near the current price.' },
  { name: 'Trend followers', share: 25, does: 'Buy when the price rises and sell when it falls.' },
  { name: 'Value investors', share: 20, does: 'Buy when the price is below what they think it is worth, and sell above it.' },
  { name: 'Market makers', share: 5, does: 'Offer to buy and sell all day. They step back when prices move fast.' },
  { name: 'Short sellers', share: 5, does: 'Sell borrowed shares when the price starts to fall, and buy them back later.' },
];
export const NORMAL_TREND = 25;

/** How many of each kind there are. Trend followers only replace noise traders. */
export function headcounts(trend: number): number[] {
  const swapped = trend - NORMAL_TREND;
  return CROWD.map(({ share }, i) => (share + (i === 0 ? -swapped : i === 1 ? swapped : 0)) * 10);
}

export const TREND: Control<number> = {
  steps: 10,
  major: 5,
  low: '0%',
  high: '50%',
  read: (trend) => trend / 5,
  write: (_, position) => position * 5,
  show: (trend) => `${trend}%`,
};

/** What each number from the engine's doing() means. */
export const BOUGHT = 1;
export const SOLD = 2;
export const PANICKING = 4;

/** Ticks before the crash, so everyone is already trading. */
export const WARMUP = 150;
// Of crashes 1 to 20, this one is closest to the middle fall at every setting.
export const SHOWN = 9;
export const CRASHES = 20;

export interface Fall {
  percent: number;
  /** Ticks from the start of the crash to the lowest price. */
  lowAfter: number;
}

/** Runs one crash and measures it. Takes about 10 milliseconds. */
export function measureFall({ CrowdMarket }: Engine, seed: number, trend: number): Fall {
  const market = new CrowdMarket(seed, trend);
  for (let i = 0; i < WARMUP; i++) market.step();
  const start = market.price();
  market.crash();
  let low = Infinity;
  let lowAfter = 0;
  for (let i = 1; i <= CRASH_TICKS; i++) {
    market.step();
    if (market.price() < low) {
      low = market.price();
      lowAfter = i;
    }
  }
  market.delete();
  return { percent: (1 - low / start) * 100, lowAfter };
}

/** All 20 crashes, one at a time, with gaps so the page keeps moving. */
export async function measureFalls(engine: Engine, trend: number): Promise<Fall[]> {
  const falls: Fall[] = [];
  for (let seed = 1; seed <= CRASHES; seed++) {
    falls.push(measureFall(engine, seed, trend));
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return falls;
}

/** Half the values are below this and half are above. */
export function middle(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return (sorted[Math.ceil(half) - 1] + sorted[Math.floor(half)]) / 2;
}
