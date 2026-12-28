// Messages between the page and the test bench: a worker that runs whole
// crashes and hands back what happened.

import type { Rule } from '../engine/crashlab.js';
import type { Frame } from '../market/protocol';

/** The crash the visitor caused on the floor. Enough to play it again exactly. */
export interface LastCrash {
  seed: number;
  traders: number;
  crashTick: number;
}

/** What happened, tick by tick. Entry 0 is tick `from`. */
export interface Run {
  from: number;
  prices: Int32Array;
  halted: Uint8Array;
  banned: Uint8Array;
}

/** The last crash again, with a rule. */
export interface Rehearsal extends Run {
  startPrice: number;
  /** Everyone's place at the lowest point. */
  low: Frame;
  fallPct: number;
  halts: number;
  haltedTicks: number;
  figures: number;
}

export type CostPart = 'fall' | 'recovery' | 'difficulty' | 'interference';

/** One full, scored session with the experiments' settings. */
export interface TrialResult extends Run {
  fair: Int32Array;
  overshootBps: number;
  recoveryTicks: number;
  haltedTicks: number;
  ordersBlocked: number;
  cost: number;
  parts: Record<CostPart, number>;
}

export type HaltFear = 'fades' | 'same' | 'grows';

export type ToBench =
  | { type: 'rehearse'; id: number; crash: LastCrash; rule: Rule }
  | { type: 'trial'; id: number; seed: number; kind: number; fear: HaltFear; rule: Rule };

export type FromBench = { id: number; result: Rehearsal | TrialResult } | { id: number; error: string };
